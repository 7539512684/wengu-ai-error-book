package cn.wengu;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.Instant;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

/** 仅导出当前学生的学习记录，不包含账号凭据或服务配置。 */
@RestController
class StudyBackup {

    private final NoteStore store;
    private final JdbcTemplate db;
    private final ObjectMapper mapper;

    StudyBackup(NoteStore store, JdbcTemplate db, ObjectMapper mapper) {
        this.store = store;
        this.db = db;
        this.mapper = mapper;
    }

    @GetMapping("/api/backup")
    @Transactional(readOnly = true)
    ResponseEntity<ObjectNode> export(@RequestAttribute String student, @RequestParam(defaultValue="") String subject) {
        var data = mapper.createObjectNode().put("version", 1).put("exportedAt", Instant.now().toString());
        var items = data.putArray("notes");
        data.set("sections", mapper.valueToTree(db.queryForList(
            "SELECT subject,name,cloth FROM notebook_sections WHERE student_id=? AND (?='' OR subject=?) ORDER BY created_at",
            student,subject,subject)));
        data.set("library", mapper.valueToTree(db.queryForList("""
            SELECT id,subject,kind,name,rank_no,tone,design,pattern_no,photo,archived
            FROM library_nodes WHERE student_id=? AND (?='' OR subject=?) ORDER BY rank_no
            """,student,subject,subject)));
        for (String id : db.queryForList(
            "SELECT id FROM notes WHERE student_id=? AND (?='' OR (subject=? AND draft=0)) ORDER BY created_at",
            String.class, student,subject,subject
        )) {
            var note = store.get(student, id);
            note.put("classificationSource",note.hasNonNull("folder")?"manual":"keyword");
            note.put("category",note.path("folder").asText(note.at("/knowledgePoints/0").asText("")));
            note.set("messages", mapper.valueToTree(store.history(student, id, Integer.MAX_VALUE)));
            var reviews = db.query(
                """
                SELECT r.reviewed_at, r.rating, r.answer_text FROM review_records r
                JOIN notes n ON n.id = r.note_id WHERE n.student_id=? AND n.id=?
                AND r.reviewed_at IS NOT NULL ORDER BY r.reviewed_at
                """,
                (r, i) -> mapper.createObjectNode()
                    .put("reviewedAt", r.getLong(1)).put("rating", r.getInt(2)).put("answerText", r.getString(3)),
                student, id
            );
            note.set("reviews", mapper.valueToTree(reviews));
            items.add(note);
        }
        return ResponseEntity.ok()
            .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=wengu-notes.json")
            .body(data);
    }
}
