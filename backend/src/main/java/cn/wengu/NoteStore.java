package cn.wengu;

import static cn.wengu.ApiError.require;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
class NoteStore {

    private final JdbcTemplate db;
    private final ObjectMapper mapper;

    private final LibraryCatalog library;

    NoteStore(JdbcTemplate db, ObjectMapper mapper, LibraryCatalog library) {
        this.library=library;
        this.db = db;
        this.mapper = mapper;
    }

    JsonNode json(String value) {
        try {
            return mapper.readTree(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    ObjectNode get(String student, String id) {
        return db
            .query(
                """
                SELECT n.*, (SELECT f.name FROM note_folders f WHERE f.note_id=n.id) AS folder,
                    (SELECT COUNT(*) FROM review_records r
                    WHERE r.note_id=n.id AND r.reviewed_at IS NOT NULL) AS review_count,
                    (SELECT MAX(r.reviewed_at) FROM review_records r WHERE r.note_id=n.id) AS last_review
                FROM notes n WHERE n.id=? AND n.student_id=?
                """,
                this::row, id, student
            )
            .stream()
            .findFirst()
            .orElseThrow(ApiError::missing);
    }

    List<ObjectNode> saved(String student, List<String> ids) {
        if (ids.isEmpty()) return List.of();
        String placeholders = String.join(",", Collections.nCopies(ids.size(), "?"));
        List<Object> args = new ArrayList<>();
        args.add(student);
        args.addAll(ids);
        var rows = db.query(
            """
            SELECT n.*, (SELECT f.name FROM note_folders f WHERE f.note_id=n.id) AS folder,
                (SELECT COUNT(*) FROM review_records r
                WHERE r.note_id=n.id AND r.reviewed_at IS NOT NULL) AS review_count,
                (SELECT MAX(r.reviewed_at) FROM review_records r WHERE r.note_id=n.id) AS last_review
            FROM notes n WHERE n.student_id=? AND n.draft=0 AND n.id IN (%s)
            """.formatted(placeholders),
            (rs, i) -> row(rs, i),
            args.toArray()
        );
        Map<String, ObjectNode> found = new HashMap<>();
        rows.forEach(note -> found.put(note.get("id").asText(), note));
        return ids.stream().map(found::get).filter(Objects::nonNull).toList();
    }

    String svgAnimation(String student, String id, String lang) {
        return db
            .query(
                """
                SELECT a.svg FROM note_svg_animations a
                JOIN notes n ON n.id=a.note_id
                WHERE a.note_id=? AND a.lang=? AND n.student_id=?
                """,
                (rs, i) -> rs.getString(1),
                id, lang, student
            )
            .stream()
            .findFirst()
            .orElse(null);
    }

    void saveSvgAnimation(String student, String id, String lang, String svg, long now) {
        Integer owned = db.queryForObject(
            "SELECT COUNT(*) FROM notes WHERE id=? AND student_id=?",
            Integer.class,
            id, student
        );
        if (owned == null || owned == 0) throw ApiError.missing();
        db.update(
            """
            INSERT INTO note_svg_animations(note_id, lang, svg, created_at)
            VALUES (?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE svg=VALUES(svg), created_at=VALUES(created_at)
            """,
            id, lang, svg, now
        );
    }

    private ObjectNode row(ResultSet r, int i) throws SQLException {
        ObjectNode n = mapper.createObjectNode();
        n.put("id", r.getString("id"))
            .put("subject", r.getString("subject"))
            .put("draft", r.getBoolean("draft"))
            .put("local", r.getBoolean("local_solution"))
            .put("version", r.getInt("version"))
            .put("masteryLevel", r.getInt("mastery_level"))
            .put("reviewCount", r.getInt("review_count"))
            .put("lastReviewedAt", r.getLong("last_review"))
            .put("createdAt", r.getLong("created_at"))
            .put("questionText", r.getString("question_text"))
            .put("wrongAnswerText", r.getString("wrong_answer"))
            .put("answerText", r.getString("answer_text"))
            .put("analysis", r.getString("analysis"))
            .put("mistakeAnalysis", r.getString("mistake_analysis"))
            .put("errorType", r.getString("error_type"))
            .put("source", r.getString("source"))
            .put("originalImageUrl", r.getString("image_url"))
            .put("userNotes", r.getString("user_notes"));
        n.set("knowledgePoints", json(r.getString("knowledge_points")));
        n.put("folder", r.getString("folder"));
        return n;
    }

    void insert(
        String student,
        String id,
        NoteForm n,
        boolean draft,
        boolean local,
        int mastery,
        long created,
        long updated
    ) {
        insertRow(student, id, n, draft, local, mastery, created, updated);
        if (!draft) library.include(student, n.subject(), n.knowledgePoints().isEmpty() ? "" : n.knowledgePoints().get(0));
    }

    private void insertRow(String student, String id, NoteForm n, boolean draft, boolean local, int mastery, long created, long updated) {
        library.lock(student);
        requireSubject(student, n.subject());
        db.update(
            """
            INSERT INTO notes(id,student_id,draft,local_solution,subject,question_text,image_url,wrong_answer,answer_text,
            analysis,mistake_analysis,error_type,knowledge_points,source,user_notes,mastery_level,created_at,updated_at)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,
            id,
            student,
            draft,
            local,
            n.subject(),
            n.questionText(),
            n.originalImageUrl(),
            n.wrongAnswerText(),
            n.answerText(),
            n.analysis(),
            n.mistakeAnalysis(),
            n.errorType(),
            mapper.valueToTree(n.knowledgePoints()).toString(),
            n.source(),
            n.userNotes(),
            mastery,
            created,
            updated
        );
    }

    private void requireSubject(String student, String subject) {
        if (!NoteForm.SUBJECTS.contains(subject)) {
            require(db.queryForObject("""
                SELECT COUNT(*) FROM library_nodes
                WHERE student_id=? AND BINARY subject=BINARY ? AND kind='book'
                """, Integer.class, student, subject) == 1);
        }
    }

    private void assignFolder(String student, String id, JsonNode body, boolean draft) {
        if(body.has("folder"))library.assign(id,body.get("folder").isNull()?null:NoteForm.field(body,"folder",200));
        if(!draft) {
            String subject=NoteForm.field(body,"subject",40);
            String category=db.queryForObject("SELECT "+LibraryCatalog.FOLDER+" FROM notes WHERE id=? AND student_id=?",
                String.class,id,student);
            library.include(student,subject,category);
        }
    }

    @Transactional
    public ObjectNode create(String student, JsonNode body, boolean draft, boolean local) {
        String id = UUID.randomUUID().toString();
        long now = System.currentTimeMillis();
        insertRow(student, id, NoteForm.parse(body), draft, local, 0, now, now);
        assignFolder(student, id, body, draft);
        return get(student, id);
    }

    @Transactional
    public ObjectNode save(String student, String id, JsonNode body) {
        NoteForm n = NoteForm.parse(body);
        library.lock(student);
        requireSubject(student, n.subject());
        long now = System.currentTimeMillis();
        int rows = db.update(
            """
            UPDATE notes SET subject=?,question_text=?,image_url=?,wrong_answer=?,answer_text=?,analysis=?,mistake_analysis=?,
            error_type=?,knowledge_points=?,source=?,user_notes=?,created_at=IF(draft=1,?,created_at),draft=0,
            version=version+1,updated_at=? WHERE student_id=? AND id=? AND version=?
            """,
            n.subject(),
            n.questionText(),
            n.originalImageUrl(),
            n.wrongAnswerText(),
            n.answerText(),
            n.analysis(),
            n.mistakeAnalysis(),
            n.errorType(),
            mapper.valueToTree(n.knowledgePoints()).toString(),
            n.source(),
            n.userNotes(),
            now,
            now,
            student,
            id,
            body.path("version").asInt()
        );
        if (rows == 0) throw ApiError.stale();
        // The stored animation explains the previous content; drop it so the next open regenerates.
        db.update("DELETE FROM note_svg_animations WHERE note_id=?", id);
        assignFolder(student, id, body, false);
        return get(student, id);
    }

    @Transactional
    public ObjectNode patch(String student, String id, JsonNode body) {
        int version = body.path("version").asInt();
        ObjectNode note = get(student, id);
        if (note.path("version").asInt() != version) throw ApiError.stale();
        int rows;
        if (note.path("draft").asBoolean()) {
            for (String key : List.of("answerText", "analysis", "mistakeAnalysis")) {
                if (body.has(key)) note.put(
                    key,
                    NoteForm.field(body, key, key.equals("answerText") ? 20000 : 50000)
                );
            }
            rows = db.update(
                """
                UPDATE notes SET answer_text=?,analysis=?,mistake_analysis=?,version=version+1,updated_at=?
                WHERE student_id=? AND id=? AND version=? AND draft=1
                """,
                note.get("answerText").asText(),
                note.get("analysis").asText(),
                note.get("mistakeAnalysis").asText(),
                System.currentTimeMillis(),
                student,
                id,
                version
            );
        } else {
            int mastery = body.path("masteryLevel").asInt(-1);
            require(mastery == 0 || mastery == 2);
            rows = db.update(
                "UPDATE notes SET mastery_level=?,version=version+1,updated_at=? WHERE student_id=? AND id=? AND version=? AND draft=0",
                mastery,
                System.currentTimeMillis(),
                student,
                id,
                version
            );
        }
        if (rows == 0) throw ApiError.stale();
        return get(student, id);
    }

    void delete(String student, String id, int version) {
        if (
            db.update("DELETE FROM notes WHERE id=? AND student_id=? AND version=?", id, student, version) == 0
        ) throw ApiError.stale();
    }

    List<ObjectNode> history(String student, String id, int limit) {
        var rows = db.query(
            """
            SELECT m.role_name,m.content,m.suggestion,m.base_version FROM tutor_messages m
            JOIN notes n ON m.note_id=n.id WHERE n.student_id=? AND n.id=? ORDER BY m.seq DESC LIMIT ?
            """,
            (r, i) -> {
                var m = mapper.createObjectNode().put("role", r.getString(1)).put("content", r.getString(2));
                if (r.getString(3) != null) m.set("suggestion", json(r.getString(3)));
                m.put("baseVersion", r.getInt(4));
                return m;
            },
            student,
            id,
            limit
        );
        Collections.reverse(rows);
        return rows;
    }

    @Transactional
    public void append(String student, String id, int version, String message, ObjectNode reply) {
        var row = db.queryForList(
            "SELECT version FROM notes WHERE student_id=? AND id=? FOR UPDATE",
            Integer.class,
            student,
            id
        );
        if (row.isEmpty() || row.get(0) != version) throw ApiError.stale();
        long now = System.currentTimeMillis();
        db.update(
            """
            INSERT INTO tutor_messages(note_id,role_name,content,suggestion,base_version,created_at)
            VALUES(?,'user',?,NULL,?,?),(?,'assistant',?,?,?,?)
            """,
            id,
            message,
            version,
            now,
            id,
            reply.path("content").asText(),
            reply.hasNonNull("suggestion") ? reply.get("suggestion").toString() : null,
            version,
            now
        );
    }
}
