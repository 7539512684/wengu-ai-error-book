package cn.wengu;

import static cn.wengu.NotesController.*;

import java.time.LocalDate;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.transaction.annotation.Transactional;

@RestController
class Statistics {

    private final JdbcTemplate db;
    private final NoteStore store;

    private final ReviewQueue queue;

    Statistics(JdbcTemplate db, NoteStore store, ReviewQueue queue) {
        this.queue = queue;
        this.db = db;
        this.store = store;
    }

    private static List<?> sorted(Map<String, Integer> counts, Map<String, Integer> done, int size) {
        return counts
            .entrySet()
            .stream()
            .sorted(Map.Entry.<String, Integer>comparingByValue().reversed())
            .limit(size)
            .map(e ->
                Map.of("name", e.getKey(), "count", e.getValue(), "mastered", done.getOrDefault(e.getKey(), 0))
            )
            .toList();
    }

    // Recommendations use only the unmastered subset in the selected period.
    private static class Focus {
        private final Map<String, Integer> subjects = new TreeMap<>();
        private final Map<String, Integer> causes = new TreeMap<>();
        private final Map<String, Integer> topics = new TreeMap<>();

        void add(String subject, String cause, com.fasterxml.jackson.databind.JsonNode tags) {
            subjects.merge(subject, 1, Integer::sum);
            if (!Set.of("待确认", "其他").contains(cause)) causes.merge(cause, 1, Integer::sum);
            for (var tag : tags) topics.merge(tag.asText(), 1, Integer::sum);
        }

        Map<String, Object> suggest() {
            for (String key : List.of("tag", "cause", "subject")) {
                var counts = key.equals("tag") ? topics : key.equals("cause") ? causes : subjects;
                var top = counts.entrySet().stream().max(Map.Entry.comparingByValue());
                if (top.isEmpty()) continue;
                var entry = top.get();
                if (entry.getValue() >= 2 || key.equals("subject"))
                    return Map.of("key", key, "value", entry.getKey(), "count", entry.getValue());
            }
            return Map.of();
        }
    }

    @GetMapping("/api/stats")
    @Transactional(readOnly = true)
    Object stats(@RequestAttribute String student, @RequestParam String from, @RequestParam String to) {
        LocalDate first = date(from),
            last = date(to);
        if (last.isBefore(first) || last.isAfter(first.plusDays(365))) throw new ApiError(400, "rangeError");
        Map<String, Integer> subjects = new TreeMap<>(),
            done = new TreeMap<>(),
            causes = new TreeMap<>(),
            tags = new TreeMap<>();
        var focus = new Focus();
        Map<LocalDate, Integer> days = new LinkedHashMap<>();
        first.datesUntil(last.plusDays(1)).forEach(d -> days.put(d, 0));
        db.query(
            """
            SELECT created_at,subject,error_type,mastery_level,knowledge_points FROM notes
            WHERE student_id=? AND draft=0 AND created_at>=? AND created_at<?
            """,
            r -> {
                LocalDate day = java.time.Instant.ofEpochMilli(r.getLong(1)).atZone(ZONE).toLocalDate();
                days.merge(day, 1, Integer::sum);
                subjects.merge(r.getString(2), 1, Integer::sum);
                causes.merge(r.getString(3), 1, Integer::sum);
                var points = store.json(r.getString(5));
                if (r.getInt(4) == 2) done.merge(r.getString(2), 1, Integer::sum);
                else focus.add(r.getString(2), r.getString(3), points);
                for (var tag : points) tags.merge(tag.asText(), 1, Integer::sum);
            },
            student,
            start(first),
            start(last.plusDays(1))
        );
        return Map.of(
            "total",
            days
                .values()
                .stream()
                .mapToInt(v -> v)
                .sum(),
            "mastered",
            done
                .values()
                .stream()
                .mapToInt(v -> v)
                .sum(),
            "days",
            days
                .entrySet()
                .stream()
                .map(e -> Map.of("name", e.getKey(), "count", e.getValue()))
                .toList(),
            "subjects",
            sorted(subjects, done, 100),
            "causes",
            sorted(causes, Map.of(), 100),
            "tags",
            sorted(tags, Map.of(), 8),
            "focus", focus.suggest(),
            "resume", queue.latest(student).<Object>map(p -> p).orElseGet(Map::of),
            "roundLimit", Reviews.ROUND_LIMIT
        );
    }
}
