package cn.wengu;

import static cn.wengu.ApiError.require;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/notes")
class NotesController {

    private final NoteStore store;
    private final NamedParameterJdbcTemplate db;
    static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private static final String SAVED_NOTES = " FROM notes WHERE student_id=:uid AND draft=0";

    private final ReviewQueue queue;

    private final LibraryCatalog library;

    NotesController(NoteStore store, NamedParameterJdbcTemplate db, ReviewQueue queue, LibraryCatalog library) {
        this.library=library;
        this.queue = queue;
        this.store = store;
        this.db = db;
    }

    @GetMapping("/{id}")
    JsonNode one(@RequestAttribute String student, @PathVariable String id) {
        return store.get(student, id);
    }

    @GetMapping("/{id}/messages")
    Object messages(@RequestAttribute String student, @PathVariable String id) {
        store.get(student, id);
        return store.history(student, id, 80);
    }

    @PostMapping("/batch")
    @Transactional(readOnly = true)
    Object batch(@RequestAttribute String student, @RequestBody JsonNode body) {
        JsonNode ids = body.path("ids");
        require(ids.isArray() && ids.size() <= 500);
        var unique = new LinkedHashSet<String>();
        for (JsonNode value : ids) {
            require(value.isTextual());
            String id = value.asText();
            require(!id.isBlank() && id.length() <= 64);
            unique.add(id);
        }
        return Map.of("items", store.saved(student, new ArrayList<>(unique)));
    }

    @PostMapping
    JsonNode create(@RequestAttribute String student, @RequestBody JsonNode body) {
        return store.create(student, body, false, false);
    }

    @PutMapping("/{id}")
    JsonNode save(@RequestAttribute String student, @PathVariable String id, @RequestBody JsonNode body) {
        return store.save(student, id, body);
    }

    @PatchMapping("/{id}")
    JsonNode patch(@RequestAttribute String student, @PathVariable String id, @RequestBody JsonNode body) {
        return store.patch(student, id, body);
    }

    @DeleteMapping("/{id}")
    void delete(@RequestAttribute String student, @PathVariable String id, @RequestParam int version) {
        store.delete(student, id, version);
    }

    static LocalDate date(String s) {
        try {
            return LocalDate.parse(s);
        } catch (DateTimeException e) {
            throw new ApiError(400, "rangeError");
        }
    }

    static long start(LocalDate d) {
        return d.atStartOfDay(ZONE).toInstant().toEpochMilli();
    }

    private record SubjectCount(String name,long count,long mastered,long addedToday,Integer cloth,
        String id,int revision,Integer tone,String design,int pattern,boolean archived) {}
    private record Folder(String name,long count,long mastered,String id,int revision,Integer tone) {}

    private static final String FOLDER = LibraryCatalog.FOLDER;

    private List<Folder> folders(String student, String subject) {
        return db.query("""
            SELECT f.name, COALESCE(c.amount,0), COALESCE(c.learned,0),f.id,f.revision,f.tone
            FROM library_nodes f LEFT JOIN (
                SELECT %s AS category, COUNT(*) AS amount, SUM(mastery_level=2) AS learned
                FROM notes WHERE student_id=:uid AND draft=0 AND subject=:subject GROUP BY category
            ) c ON c.category=f.name
            WHERE f.student_id=:uid AND f.subject=:subject AND f.kind='folder'
            ORDER BY f.name='',f.rank_no,c.amount DESC,f.name
            """.formatted(FOLDER),Map.of("uid", student, "subject", subject),
            (r,i)->new Folder(r.getString(1),r.getLong(2),r.getLong(3),r.getString(4),r.getInt(5),r.getObject(6,Integer.class)));
    }

    @PostMapping("/sections")
    @Transactional
    void createSection(@RequestAttribute String student, @RequestBody JsonNode body) {
        String subject = NoteForm.field(body, "subject", 40);
        String name = NoteForm.field(body, "name", 200);
        var args = new HashMap<String, Object>();
        args.put("uid", student);
        args.put("subject", subject);
        args.put("name", name);
        args.put("now", System.currentTimeMillis());
        require(!subject.isBlank());
        library.lock(student);
        Integer exists=db.queryForObject("""
            SELECT COUNT(*) FROM library_nodes WHERE student_id=:uid AND subject=:subject AND kind='book'
            """,args,Integer.class);
        if (body.has("name")) {
            require(exists == 1 && !name.isBlank() && name.length() <= 40 && !name.equals("未分类"));
            if (folders(student, subject).stream().anyMatch(f -> f.name().equals(name)))
                throw new ApiError(409, "sectionExists");
            args.put("cloth", null);
        } else {
            require(subject.length() <= 12 && subject.matches("[\\p{L}\\p{N} ·-]+") &&
                subject.matches(".*[\\p{L}\\p{N}].*"));
            int cloth = body.path("cloth").asInt(0);
            require(cloth >= 0 && cloth < 6);
            if (exists == 1) throw new ApiError(409, "sectionExists");
            args.put("cloth", cloth);
        }
        db.update("""
            INSERT INTO notebook_sections(student_id,subject,name,cloth,created_at)
            VALUES(:uid,:subject,:name,:cloth,:now)
            """, args);
        library.include(student,subject,name);
        if(body.has("tone")){
            String key=library.id(student,subject,name.isEmpty()?"book":"folder",name);
            library.style(student,library.node(student,key),body);
        }
        if(name.isEmpty()&&body.hasNonNull("after")){
            var ids=new ArrayList<>(overview(student,LocalDate.now(ZONE)).subjects().stream().map(SubjectCount::id).toList());
            String key=library.id(student,subject,"book","");
            ids.remove(key);
            int at=ids.indexOf(body.get("after").asText());
            if(at<0)throw ApiError.stale();
            ids.add(at+1,key);
            var array=com.fasterxml.jackson.databind.node.JsonNodeFactory.instance.arrayNode();
            ids.forEach(array::add);
            library.reorder(student,library.node(student,key),array);
        }
    }

    private record Totals(long count, long pending) {}

    private record Overview(long total, long mastered, long addedToday, List<SubjectCount> subjects, List<SubjectCount> archived) {}

    // The shelf and home totals always describe all saved notes, independent of filters and pagination.
    private Overview overview(String student, LocalDate today) {
        var subjects = db.query(
            """
            SELECT b.subject,COALESCE(n.total,0),COALESCE(n.learned,0),COALESCE(n.added,0),s.cloth,
                b.id,b.revision,b.tone,b.design,b.pattern_no,b.archived
            FROM library_nodes b LEFT JOIN (
                SELECT subject, COUNT(*) AS total, SUM(mastery_level=2) AS learned,
                    SUM(created_at>=:midnight AND created_at<:tomorrow) AS added
                FROM notes WHERE student_id=:uid AND draft=0 GROUP BY subject
            ) n ON b.subject=n.subject
            LEFT JOIN notebook_sections s ON s.student_id=b.student_id AND s.subject=b.subject AND s.name=''
            WHERE b.student_id=:uid AND b.kind='book'
            ORDER BY b.rank_no,n.total DESC,b.subject
            """,
            Map.of("uid", student, "midnight", start(today), "tomorrow", start(today.plusDays(1))),
            (rs, i) -> new SubjectCount(rs.getString(1),rs.getLong(2),rs.getLong(3),rs.getLong(4),
                rs.getObject(5,Integer.class),rs.getString(6),rs.getInt(7),rs.getObject(8,Integer.class),
                rs.getString(9),rs.getInt(10),rs.getBoolean(11))
        );
        return new Overview(
            subjects.stream().mapToLong(SubjectCount::count).sum(),
            subjects.stream().mapToLong(SubjectCount::mastered).sum(),
            subjects.stream().mapToLong(SubjectCount::addedToday).sum(),
            subjects.stream().filter(b -> !b.archived()).toList(),
            subjects.stream().filter(SubjectCount::archived).toList()
        );
    }

    // The notebook and review queue select the same set before applying their own ordering.
    static String savedFilter(Map<String, String> filter, Map<String, Object> params) {
        String where = SAVED_NOTES;
        where += switch (filter.getOrDefault("status", "")) {
            case "" -> "";
            case "mastered" -> " AND mastery_level=2";
            case "review" -> " AND mastery_level<>2";
            default -> throw new ApiError(400, "invalid");
        };
        for (String key : List.of("subject", "cause", "tag", "q", "from", "to")) {
            String value = filter.getOrDefault(key, "").strip();
            if (value.isEmpty()) continue;
            require(value.length() <= 200);
            params.put(key, value);
            where += switch (key) {
                case "subject" -> " AND subject=:subject";
                case "cause" -> " AND error_type=:cause";
                case "tag" -> " AND JSON_CONTAINS(knowledge_points,JSON_QUOTE(:tag))";
                case "q" -> """
                     AND (LOCATE(:q,question_text)>0 OR LOCATE(:q,mistake_analysis)>0
                       OR LOCATE(:q,error_type)>0 OR LOCATE(:q,CAST(knowledge_points AS CHAR))>0)
                    """;
                case "from" -> {
                    params.put(key, start(date(value)));
                    yield " AND created_at>=:from";
                }
                case "to" -> {
                    params.put(key, start(date(value).plusDays(1)));
                    yield " AND created_at<:to";
                }
                default -> "";
            };
        }
        if ("1".equals(filter.get("unfiled")) || !filter.getOrDefault("folder", "").isBlank()) {
            String name = filter.getOrDefault("folder", "").strip();
            require(name.length() <= 200 && params.containsKey("subject"));
            params.put("folder", "1".equals(filter.get("unfiled")) ? "" : name);
            where += " AND " + FOLDER + "=:folder";
        }
        return where;
    }

    @GetMapping
    @Transactional(readOnly = true)
    Object list(
        @RequestAttribute String student,
        @RequestParam Map<String, String> filter,
        @RequestParam(defaultValue = "1") int page,
        @RequestParam(defaultValue = "15") int limit
    ) {
        require(page >= 1 && page <= 100000 && limit > 0 && limit <= 50);
        LocalDate today = LocalDate.now(ZONE);
        String order = switch (filter.getOrDefault("order", "newest")) {
            case "oldest" -> " ORDER BY created_at ASC,id ASC";
            case "newest" -> " ORDER BY created_at DESC,id DESC";
            default -> throw new ApiError(400, "invalid");
        };
        Map<String, Object> params = new HashMap<>();
        params.put("uid", student);
        String where = savedFilter(filter, params);
        // Keep the recommended question on page one, even when it is an older unfinished exercise.
        if ("review".equals(filter.get("status")) && filter.containsKey("first")) {
            require(filter.get("first").length() <= 64);
            params.put("first", filter.get("first"));
            order = " ORDER BY (id=:first) DESC, created_at DESC, id DESC";
        }
        params.put("take", limit);
        params.put("skip", (page - 1) * limit);
        var items = db.query(
            """
            SELECT id,subject,LEFT(question_text,250) AS question_text,knowledge_points,mastery_level,created_at,error_type,version,%s AS folder
            """.formatted(FOLDER) +
                where +
                order + " LIMIT :take OFFSET :skip",
            params,
            (rs, i) -> {
                var time = Instant.ofEpochMilli(rs.getLong(6)).atZone(ZONE);
                return Map.of(
                    "id",
                    rs.getString(1),
                    "subject",
                    rs.getString(2),
                    "questionText",
                    rs.getString(3),
                    "knowledgePoints",
                    store.json(rs.getString(4)),
                    "masteryLevel",
                    rs.getInt(5),
                    "errorType",
                    rs.getString(7),
                    "date",
                    time.toLocalDate(),
                    "version", rs.getInt(8),
                    "folder", rs.getString(9),
                    "time",
                    time.format(DateTimeFormatter.ofPattern("HH:mm"))
                );
            }
        );
        var drafts = db.queryForList(
            """
            SELECT id,subject,LEFT(question_text,80) AS questionText,version,updated_at AS updatedAt FROM notes
            WHERE student_id=:uid AND draft=1 ORDER BY updated_at DESC LIMIT 30
            """,
            params
        );
        Overview overview = overview(student, today);
        var totals = where.equals(SAVED_NOTES)
            ? new Totals(overview.total(), overview.total() - overview.mastered())
            : db.queryForObject("SELECT COUNT(*), SUM(mastery_level<>2)" + where, params,
                (rs, i) -> new Totals(rs.getLong(1), rs.getLong(2)));
        var response = new LinkedHashMap<String, Object>();
        if (params.containsKey("subject") && "1".equals(filter.get("sections"))) {
            response.put("folders", folders(student, (String) params.get("subject")));
            response.put("automaticCount", db.queryForObject("""
                SELECT COUNT(*) FROM notes WHERE student_id=:uid AND subject=:subject AND draft=0
                AND JSON_LENGTH(knowledge_points)>0 AND NOT EXISTS (
                    SELECT 1 FROM note_folders WHERE note_id=notes.id
                )
                """, params, Integer.class));
        }
        if ("review".equals(filter.get("preview")) && overview.total() > overview.mastered()) {
            response.put("reviewPreview", queue.preview(student, today));
        }
        response.putAll(Map.of(
            "overview",
            overview,
            "items",
            items,
            "today",
            today,
            "drafts",
            drafts,
            "total",
            totals.count(),
            "reviewTotal", totals.pending()
        ));
        return response;
    }
}
