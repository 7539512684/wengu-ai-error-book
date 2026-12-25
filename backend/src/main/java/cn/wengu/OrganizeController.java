package cn.wengu;

import static cn.wengu.ApiError.require;
import static cn.wengu.TopicSuggestions.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/library/{id}")
class OrganizeController {
    static final int LIMIT = 20;
    private final JdbcTemplate db;
    private final LibraryCatalog library;
    private final ObjectMapper json;
    private final DeepSeekClient ai;
    private final Throttle throttle;

    OrganizeController(JdbcTemplate db, LibraryCatalog library, ObjectMapper json, DeepSeekClient ai, Throttle throttle) {
        this.db = db;
        this.library = library;
        this.json = json;
        this.ai = ai;
        this.throttle = throttle;
    }

    private String subject(String student, String id, JsonNode body) {
        var book = library.node(student, id);
        require(book.book());
        if (book.archived() || book.revision() != body.path("revision").asInt(-1)) throw ApiError.stale();
        return book.subject();
    }

    // No transaction or locks held while waiting for the model. Nothing is written by this endpoint.
    @PostMapping("/suggest")
    Object suggest(@RequestAttribute String student, @PathVariable String id, @RequestBody JsonNode body) {
        String subject = subject(student, id, body);
        String condition = switch (body.path("scope").asText()) {
            case "unfiled" -> LibraryCatalog.FOLDER + "=''";
            case "automatic" -> "JSON_LENGTH(knowledge_points)>0 AND NOT EXISTS (SELECT 1 FROM note_folders WHERE note_id=notes.id)";
            default -> throw new ApiError(400,"invalid");
        };
        int page = body.path("page").asInt(1);
        require(page > 0 && page <= 100000);
        boolean remote = body.path("remote").isBoolean() && body.get("remote").booleanValue();
        boolean en = body.path("lang").asText().equals("en");
        List<Question> questions = db.query("""
            SELECT id, version, LEFT(question_text,800), knowledge_points, %s
            FROM notes WHERE student_id=? AND subject=? AND draft=0 AND %s
            ORDER BY created_at DESC,id ASC LIMIT ? OFFSET ?
            """.formatted(LibraryCatalog.FOLDER, condition), (r,n) -> {
                try {
                    var tags = json.readValue(r.getString(4), String[].class);
                    return new Question(r.getString(1), r.getInt(2), r.getString(3),
                        Arrays.stream(tags).limit(5).toList(), r.getString(5));
                } catch (java.io.IOException error) {
                    throw new IllegalStateException(error);
                }
            }, student, subject, LIMIT, (page-1)*LIMIT);
        List<String> folders = db.queryForList("""
            SELECT name FROM library_nodes WHERE student_id=? AND subject=? AND kind='folder' AND name<>''
            ORDER BY rank_no,name
            """, String.class, student, subject);
        List<Choice> suggestions = remote && !questions.isEmpty()
            ? recommend(student, subject, questions, folders, en)
            : questions.stream().map(q -> local(subject, q, folders, en)).toList();
        var items = json.createArrayNode();
        for (int i=0; i<questions.size(); i++) {
            var q = questions.get(i);
            var choice = suggestions.get(i);
            items.addObject().put("id", q.id()).put("version", q.version()).put("text", q.text())
                .put("from", q.from()).put("folder", choice.folder()).put("reason", choice.reason());
        }
        return Map.of("items", items, "provider", remote ? "deepseek" : "local", "limit", LIMIT);
    }

    private List<Choice> recommend(String student, String subject, List<Question> questions,
                                  List<String> folders, boolean en) {
        if (!ai.enabled()) throw new ApiError(503,"unconfigured");
        if (!Boolean.TRUE.equals(db.queryForObject("SELECT ai_consent FROM students WHERE id=?", Boolean.class, student)))
            throw new ApiError(403,"consentNeeded");
        throttle.hit("ai"+student, 60);
        var input = json.createObjectNode().put("subject",subject);
        input.set("folders", json.valueToTree(folders.stream().limit(100).toList()));
        var rows = input.putArray("questions");
        // Use temporary indexes. Never send account details, database IDs, images, answers or chat.
        for (int i=0; i<questions.size(); i++) {
            Question q = questions.get(i);
            rows.addObject().put("index",i).put("question",q.text()).put("current",q.from())
                .set("tags",json.valueToTree(q.tags()));
        }
        return decode(ai.ask("organize",en,input,""),questions.size(),folders);
    }

    @PostMapping("/organize")
    @Transactional
    Map<String,String> organize(@RequestAttribute String student, @PathVariable String id, @RequestBody JsonNode body) {
        library.lock(student);
        String subject = subject(student, id, body);
        var moves = body.path("moves");
        require(moves.isArray() && !moves.isEmpty() && moves.size() <= LIMIT);
        String batch = UUID.randomUUID().toString();
        var seen = new HashSet<String>();
        var created = new HashMap<String,LibraryCatalog.Node>();
        for (var move : moves) {
            require(seen.add(NoteForm.field(move,"id",64)));
            String name = NoteForm.field(move,"to",200);
            String target = NoteForm.field(move,"target",36);
            require(!name.isBlank());
            LibraryCatalog.Node dest;
            if (target.isEmpty()) {
                require(validName(name));
                dest = created.computeIfAbsent(name, key -> {
                    if (db.queryForObject("""
                        SELECT COUNT(*) FROM library_nodes WHERE student_id=? AND subject=? AND kind='folder' AND name=?
                        """, Integer.class,student,subject,key) != 0) throw ApiError.stale();
                    library.ensure(student,subject,"folder",key);
                    return library.node(student,library.id(student,subject,"folder",key));
                });
            } else {
                dest = library.node(student,target);
                if (dest.book() || !dest.subject().equals(subject) || !dest.name().equals(name))
                    throw ApiError.stale();
            }
            require(library.moveOne(student,dest,move,batch,target.isEmpty() ? "organize-new" : "organize"));
        }
        return Map.of("batch",batch);
    }
}
