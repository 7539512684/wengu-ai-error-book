package cn.wengu;

import static cn.wengu.ApiError.require;
import static cn.wengu.NotesController.*;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.LocalDate;
import java.util.*;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/reviews")
class Reviews {
    static final int ROUND_LIMIT = 10;
    private final NamedParameterJdbcTemplate db;
    private final NoteStore store;

    private final ReviewQueue queue;

    Reviews(NamedParameterJdbcTemplate db, NoteStore store, ReviewQueue queue) {
        this.queue = queue;
        this.db = db;
        this.store = store;
    }

    record Item(String noteId, String subject, String title, Integer rating, String attempt) {}
    record Round(String id, List<Item> items, JsonNode current) {}

    @PostMapping
    @Transactional
    Map<String, Object> create(@RequestAttribute String student, @RequestParam Map<String, String> filter) {
        return assign(queue.pick(student, filter, LocalDate.now(ZONE), false));
    }

    @PostMapping("/today")
    @Transactional
    Map<String, Object> startToday(
        @RequestAttribute String student, @RequestParam(defaultValue = "") String first
    ) {
        require(first.length() <= 64);
        // Two tabs opening Today together must resume the same unfinished round.
        db.queryForObject("SELECT id FROM students WHERE id=:uid FOR UPDATE", Map.of("uid", student), String.class);
        var day = LocalDate.now(ZONE);
        if (!first.isEmpty()) {
            var pending = db.queryForList(
                "SELECT id FROM notes WHERE student_id=:uid AND id=:first AND draft=0 AND mastery_level<>2 FOR UPDATE",
                Map.of("uid", student, "first", first), String.class);
            if (pending.isEmpty()) throw ApiError.stale();
        }
        var active = queue.latest(student);
        if (active.isPresent()) {
            // Never reorder a round already open in another tab. A different choice is a single exercise.
            if (!first.isEmpty() && !first.equals(queue.preview(student, day).get("noteId")))
                return assign(List.of(first));
            return Map.of("id", active.get().id(), "total", active.get().total());
        }
        var ids = new ArrayList<>(queue.pick(student, Map.of(), day, true));
        if (!first.isEmpty()) {
            ids.remove(first);
            ids.add(0, first);
        }
        return assign(ids.subList(0, Math.min(ids.size(), ROUND_LIMIT)));
    }

    private Map<String, Object> assign(List<String> ids) {
        if (ids.isEmpty()) return Map.of("total", 0);
        String id = UUID.randomUUID().toString();
        long now = System.currentTimeMillis();
        for (int i = 0; i < ids.size(); i++) {
            db.update(
                """
                INSERT INTO review_records(round_id, position_no, note_id, assigned_at)
                VALUES(:round, :position, :note, :now)
                """,
                Map.of("round", id, "position", i, "note", ids.get(i), "now", now)
            );
        }
        return Map.of("id", id, "total", ids.size());
    }

    @GetMapping("/{round}")
    @Transactional(readOnly = true)
    Round read(@RequestAttribute String student, @PathVariable String round) {
        var items = db.query(
            """
            SELECT n.id, n.subject, LEFT(n.question_text, 160), r.rating, r.answer_text
            FROM review_records r JOIN notes n ON n.id=r.note_id
            WHERE r.round_id=:round AND n.student_id=:student AND n.draft=0
              AND (r.rating IS NOT NULL OR n.mastery_level<>2)
            ORDER BY r.position_no
            """,
            Map.of("round", round, "student", student),
            (r, i) -> new Item(r.getString(1), r.getString(2), r.getString(3),
                r.getObject(4, Integer.class), r.getString(5))
        );
        if (items.isEmpty()) throw ApiError.missing();
        var current = items.stream().filter(item -> item.rating() == null).findFirst();
        return new Round(round, items, current.map(item -> store.get(student, item.noteId())).orElse(null));
    }

    private record Slot(String id, Integer rating, String answer) {}

    @PostMapping("/{round}/grade")
    @Transactional
    Round grade(@RequestAttribute String student, @PathVariable String round, @RequestBody JsonNode body) {
        String note = NoteForm.field(body, "noteId", 64);
        String answer = NoteForm.field(body, "answerText", 20000);
        int rating = body.path("rating").asInt(-1);
        int version = body.path("version").asInt();
        require(!note.isEmpty() && body.path("rating").isInt() && rating >= 0 && rating <= 2);
        require(body.path("version").isInt() && version > 0);

        var params = Map.of("round", round, "student", student, "note", note, "rating", rating,
            "version", version, "answer", answer, "now", System.currentTimeMillis());
        // Serialise submissions for this round. An identical retry after a lost response is read-only.
        var slots = db.query(
            """
            SELECT r.note_id,r.rating,r.answer_text FROM review_records r JOIN notes n ON n.id=r.note_id
            WHERE r.round_id=:round AND n.student_id=:student AND n.draft=0
              AND (r.rating IS NOT NULL OR n.mastery_level<>2)
            ORDER BY r.position_no FOR UPDATE
            """, params,
            (r, i) -> new Slot(r.getString(1), r.getObject(2, Integer.class), r.getString(3))
        );
        var slot = slots.stream().filter(s -> s.id().equals(note)).findFirst().orElseThrow(ApiError::missing);
        if (slot.rating() != null) {
            if (slot.rating() == rating && answer.equals(slot.answer())) return read(student, round);
            throw ApiError.stale();
        }
        if (!slots.stream().filter(s -> s.rating() == null).findFirst().orElseThrow().id().equals(note))
            throw ApiError.stale();

        if (db.update(
            """
            UPDATE notes SET mastery_level=:rating, version=version+1, updated_at=:now
            WHERE id=:note AND student_id=:student AND draft=0 AND version=:version
            """, params
        ) != 1) throw ApiError.stale();
        if (db.update(
            """
            UPDATE review_records SET rating=:rating, answer_text=:answer, reviewed_at=:now
            WHERE round_id=:round AND note_id=:note AND rating IS NULL
            """, params
        ) != 1) throw ApiError.stale();
        return read(student, round);
    }
}
