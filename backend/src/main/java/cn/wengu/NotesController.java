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

    NotesController(NoteStore store, NamedParameterJdbcTemplate db, ReviewQueue queue) {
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

    @PostMapping
    JsonNode create(@RequestAttribute String student, @RequestBody JsonNode body) {
        return store.create(student, body, false, false);
    }

    // A draft is an unsaved note used by the editor's AI conversation; it is
    // invisible to the notebook, review queue and statistics until saved.
    @PostMapping("/draft")
    JsonNode draft(@RequestAttribute String student, @RequestBody JsonNode body) {
        return store.create(student, body, true, false);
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

    private record SubjectCount(String name, long count, long mastered, long addedToday) {}

    private record Totals(long count, long pending) {}

    private record Overview(long total, long mastered, long addedToday, List<SubjectCount> subjects) {}

    // The shelf and home totals always describe all saved notes, independent of filters and pagination.
    private Overview overview(String student, LocalDate today) {
        var subjects = db.query(
            """
            SELECT subject, COUNT(*) AS amount, SUM(mastery_level=2),
                SUM(created_at>=:midnight AND created_at<:tomorrow)
            FROM notes WHERE student_id=:uid AND draft=0
            GROUP BY subject ORDER BY amount DESC, subject
            """,
            Map.of("uid", student, "midnight", start(today), "tomorrow", start(today.plusDays(1))),
            (rs, i) -> new SubjectCount(rs.getString(1), rs.getLong(2), rs.getLong(3), rs.getLong(4))
        );
        return new Overview(
            subjects.stream().mapToLong(SubjectCount::count).sum(),
            subjects.stream().mapToLong(SubjectCount::mastered).sum(),
            subjects.stream().mapToLong(SubjectCount::addedToday).sum(),
            subjects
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
            SELECT id,subject,LEFT(question_text,250) AS question_text,knowledge_points,mastery_level,created_at,error_type
            """ +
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
                    "time",
                    time.format(DateTimeFormatter.ofPattern("HH:mm"))
                );
            }
        );
        var drafts = db.queryForList(
            """
            SELECT id,LEFT(question_text,80) AS questionText,version FROM notes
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
