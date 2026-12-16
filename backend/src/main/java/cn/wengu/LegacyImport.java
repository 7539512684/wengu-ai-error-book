package cn.wengu;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.*;
import java.sql.*;
import java.util.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** 仅在显式指定旧库时运行。源数据库以只读模式打开，目标库写入为单一事务。 */
@Component
@ConditionalOnProperty(name = "wengu.import-sqlite")
class LegacyImport implements ApplicationRunner {

    private static final Logger LOG = LoggerFactory.getLogger(LegacyImport.class);
    private final JdbcTemplate db;
    private final NoteStore notes;
    private final ObjectMapper mapper;
    private final Path file;

    LegacyImport(
        JdbcTemplate db,
        NoteStore notes,
        ObjectMapper mapper,
        @Value("${wengu.import-sqlite}") String file
    ) {
        this.db = db;
        this.notes = notes;
        this.mapper = mapper;
        this.file = Path.of(file).toAbsolutePath();
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void run(ApplicationArguments args) throws Exception {
        if (!Files.isRegularFile(file)) throw new IllegalArgumentException("未找到旧数据库");
        if (db.queryForObject("SELECT COUNT(*) FROM legacy_imports", Long.class) > 0) {
            LOG.info("此前已导入，跳过重复执行");
            return;
        }
        if (db.queryForObject("SELECT COUNT(*) FROM students", Long.class) > 0) throw new IllegalStateException(
            "导入仅允许空目标库，避免混入已有数据"
        );
        int users = 0,
            saved = 0,
            drafts = 0,
            messages = 0;
        try (
            var source = DriverManager.getConnection(
                "jdbc:sqlite:" + file.toUri().toASCIIString() + "?mode=ro"
            );
            Statement s = source.createStatement()
        ) {
            s.execute("PRAGMA query_only=ON");
            source.setAutoCommit(false);
            try (var r = s.executeQuery("SELECT * FROM User")) {
                while (r.next()) {
                    db.update(
                        """
                        INSERT INTO students(id,email,name,password_hash,stage,theme,ai_consent,enabled,created_at)
                        VALUES(?,?,?,?,?,?,?,?,?)
                        """,
                        r.getString("id"),
                        r.getString("email"),
                        str(r, "name"),
                        r.getString("password"),
                        str(r, "educationStage"),
                        str(r, "themePreference"),
                        r.getObject("aiDataConsentAt") != null,
                        r.getBoolean("isActive"),
                        r.getLong("createdAt")
                    );
                    users++;
                }
            }
            Map<String, List<String>> tags = new HashMap<>();
            try (
                var r = s.executeQuery(
                    """
                    SELECT a.A,k.name FROM _ErrorItemToKnowledgeTag a JOIN KnowledgeTag k ON k.id=a.B ORDER BY a.A,k.name
                    """
                )
            ) {
                while (r.next())
                    tags.computeIfAbsent(r.getString(1), key -> new ArrayList<>()).add(r.getString(2));
            }
            try (
                var r = s.executeQuery(
                    """
                    SELECT e.*,COALESCE(s.userId,e.userId) AS owner,s.name AS notebook
                    FROM ErrorItem e LEFT JOIN Subject s ON e.subjectId=s.id
                    """
                )
            ) {
                while (r.next()) {
                    String id = r.getString("id"),
                        book = str(r, "notebook"),
                        image = str(r, "originalImageUrl");
                    String subject = NoteForm.SUBJECTS.stream()
                        .filter(book::contains)
                        .findFirst()
                        .orElse("其他");
                    String cause = str(r, "errorType");
                    if (!image.isEmpty() && !image.startsWith("data:image/")) throw new IllegalStateException(
                        "存在外部原图，请先在旧项目转为内嵌图片后再导入"
                    );
                    NoteForm n = new NoteForm(
                        subject,
                        str(r, "questionText"),
                        str(r, "wrongAnswerText"),
                        str(r, "answerText"),
                        str(r, "mistakeAnalysis"),
                        str(r, "analysis"),
                        cause.isBlank() ? "待确认" : cause,
                        tags.getOrDefault(id, List.of()),
                        str(r, "userNotes"),
                        str(r, "source"),
                        image
                    );
                    notes.insert(
                        r.getString("owner"),
                        id,
                        n,
                        false,
                        false,
                        r.getInt("masteryLevel"),
                        r.getLong("createdAt"),
                        r.getLong("updatedAt")
                    );
                    saved++;
                }
            }
            try (
                var r = s.executeQuery(
                    """
                    SELECT i.* FROM ImportTask i JOIN TutorThread t ON t.taskId=i.id WHERE i.status='review'
                    """
                )
            ) {
                while (r.next()) {
                    var draft = mapper.readTree(r.getString("result")).deepCopy();
                    ((com.fasterxml.jackson.databind.node.ObjectNode) draft).put(
                        "originalImageUrl",
                        str(r, "imageData")
                    );
                    notes.insert(
                        r.getString("userId"),
                        r.getString("id"),
                        NoteForm.parse(draft),
                        true,
                        draft.path("local").asBoolean(),
                        0,
                        r.getLong("createdAt"),
                        r.getLong("updatedAt")
                    );
                    drafts++;
                }
            }
            try (
                var r = s.executeQuery(
                    """
                    SELECT m.*,COALESCE(t.errorItemId,t.taskId) AS note,t.userId FROM TutorMessage m
                    JOIN TutorThread t ON t.id=m.threadId ORDER BY m.createdAt,m.id
                    """
                )
            ) {
                while (r.next()) {
                    int count = db.update(
                        """
                        INSERT INTO tutor_messages(note_id,role_name,content,suggestion,created_at)
                        SELECT id,?,?,?,? FROM notes WHERE id=? AND student_id=?
                        """,
                        r.getString("role"),
                        r.getString("content"),
                        r.getString("suggestion"),
                        r.getLong("createdAt"),
                        r.getString("note"),
                        r.getString("userId")
                    );
                    if (count != 1) throw new IllegalStateException("对话归属未找到，导入回滚");
                    messages++;
                }
            }
        }
        db.update(
            "INSERT INTO legacy_imports (source_name,finished_at) VALUES('student-v1',?)",
            System.currentTimeMillis()
        );
        LOG.info("迁移完成 users={} saved={} drafts={} messages={}", users, saved, drafts, messages);
    }

    private static String str(ResultSet r, String key) throws SQLException {
        return Objects.toString(r.getString(key), "");
    }
}
