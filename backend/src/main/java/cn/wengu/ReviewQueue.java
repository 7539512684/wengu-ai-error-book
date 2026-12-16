package cn.wengu;

import static cn.wengu.NotesController.*;

import java.time.LocalDate;
import java.util.*;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

/** One selection order for the Today preview and the round that opens from it. */
@Repository
class ReviewQueue {
    private final NamedParameterJdbcTemplate db;
    private final NoteStore store;

    ReviewQueue(NamedParameterJdbcTemplate db, NoteStore store) {
        this.db = db;
        this.store = store;
    }

    record Progress(String id, int finished, int total) {}

    Optional<Progress> latest(String student) {
        return db.query(
            """
            SELECT r.round_id, COUNT(r.rating), COUNT(*)
            FROM review_records r JOIN notes n ON n.id=r.note_id
            WHERE n.student_id=:uid AND n.draft=0
              AND (r.rating IS NOT NULL OR n.mastery_level<>2)
            GROUP BY r.round_id HAVING COUNT(r.rating)<COUNT(*)
            ORDER BY MAX(COALESCE(r.reviewed_at,r.assigned_at)) DESC, r.round_id DESC LIMIT 1
            """, Map.of("uid", student),
            (r, i) -> new Progress(r.getString(1), r.getInt(2), r.getInt(3))
        ).stream().findFirst();
    }

    List<String> pick(String student, Map<String, String> filter, LocalDate day, boolean todayPage) {
        var params = new HashMap<String, Object>();
        params.put("uid", student);
        params.put("limit", Reviews.ROUND_LIMIT);
        params.put("today", start(day));
        var pending = new HashMap<>(filter);
        pending.put("status", "review");
        String where = savedFilter(pending, params);
        if (filter.containsKey("retry")) {
            params.put("retry", filter.get("retry"));
            where += " AND id IN (SELECT note_id FROM review_records WHERE round_id=:retry AND rating<2)";
        }
        // Push today's attempts behind untouched notes. Only Today gives new entries priority.
        String newest = todayPage
            ? "CASE WHEN created_at>=:today AND last_try IS NULL THEN created_at END DESC, "
            : "";
        return db.query(
            "SELECT id, (SELECT MAX(reviewed_at) FROM review_records WHERE note_id=notes.id) AS last_try" +
            where + " ORDER BY IF(COALESCE(last_try,0)>=:today,1,0), " + newest +
            "mastery_level, last_try, created_at, id LIMIT :limit",
            params, (r, i) -> r.getString(1)
        );
    }

    // Never include the solution, attempts or the (potentially large) original image.
    Map<String, Object> preview(String student, LocalDate day) {
        var active = latest(student);
        var params = new HashMap<String, Object>();
        params.put("uid", student);
        int total;
        String select = "SELECT n.id,n.subject,LEFT(n.question_text,500),n.knowledge_points FROM notes n ";
        if (active.isPresent()) {
            var progress = active.get();
            total = progress.total();
            params.put("round", progress.id());
            select += """
                JOIN review_records r ON r.note_id=n.id
                WHERE n.student_id=:uid AND n.draft=0 AND n.mastery_level<>2
                AND r.round_id=:round AND r.rating IS NULL ORDER BY r.position_no LIMIT 1
                """;
        } else {
            var ids = pick(student, Map.of(), day, true);
            if (ids.isEmpty()) return Map.of();
            total = ids.size();
            params.put("id", ids.get(0));
            select += "WHERE n.student_id=:uid AND n.draft=0 AND n.id=:id";
        }
        return db.query(select, params, (r, i) -> Map.<String, Object>of(
            "noteId", r.getString(1), "subject", r.getString(2),
            "questionText", r.getString(3), "knowledgePoints", store.json(r.getString(4)),
            "round", active.map(Progress::id).orElse(""),
            "finished", active.map(Progress::finished).orElse(0), "total", total
        )).stream().findFirst().orElseGet(Map::of);
    }
}
