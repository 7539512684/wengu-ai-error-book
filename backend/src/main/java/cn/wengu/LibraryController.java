package cn.wengu;

import static cn.wengu.ApiError.require;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/library")
class LibraryController {
    private final LibraryCatalog library;
    private final JdbcTemplate db;

    LibraryController(LibraryCatalog library, JdbcTemplate db){
        this.library=library;
        this.db=db;
    }

    @GetMapping("/{id}/cover")
    Map<String,String> cover(@RequestAttribute String student,@PathVariable String id){
        var photo=db.queryForList("SELECT photo FROM library_nodes WHERE id=? AND student_id=? AND design='photo'",
            String.class,id,student);
        if(photo.isEmpty())throw ApiError.missing();
        return Map.of("photo",photo.get(0));
    }

    @PostMapping("/undo")
    @Transactional
    void undo(@RequestAttribute String student,@RequestBody JsonNode body){
        library.lock(student);
        library.undo(student,NoteForm.field(body,"batch",36));
    }

    @PostMapping("/{id}")
    @Transactional
    Map<String,String> update(@RequestAttribute String student,@PathVariable String id,@RequestBody JsonNode body){
        library.lock(student);
        var n=library.node(student,id);
        if(body.path("revision").asInt()!=n.revision())throw ApiError.stale();
        String name=NoteForm.field(body,"name",200),target=NoteForm.field(body,"target",36);
        switch(body.path("action").asText()){
            case "update" -> {
                if(body.has("name")){
                    if(n.book())library.changeBook(student,n,name,false);
                    else library.changeFolder(student,n,name,false);
                }
                if(body.has("tone"))library.style(student,n,body);
            }
            case "archive","restore" -> {
                boolean archive=body.get("action").asText().equals("archive");
                require(n.book() && archive!=n.archived());
                if(archive)require(db.queryForObject("""
                    SELECT COUNT(*) FROM library_nodes WHERE student_id=? AND kind='book' AND archived=0
                    """,Integer.class,student)>1);
                db.update("UPDATE library_nodes SET archived=?,revision=revision+1 WHERE id=? AND student_id=?",
                    archive,id,student);
            }
            case "remove" -> {
                if(n.book())library.changeBook(student,n,target,true);
                else library.changeFolder(student,n,target,true);
            }
            case "order" -> library.reorder(student,n,body.path("order"));
            case "move" -> {return Map.of("batch",library.move(student,n,body.path("notes")));}
            default -> throw new ApiError(400,"invalid");
        }
        return Map.of("id",id);
    }
}
