package cn.wengu;

import static cn.wengu.ApiError.require;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.*;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Preserve the public subject and folder names used by review URLs and legacy exports.
 * IDs and display preferences are separate so upgrading never edits a saved answer. */
@Service
class LibraryCatalog implements ApplicationRunner {
    static final String FOLDER = """
        COALESCE((SELECT f.name FROM note_folders f WHERE f.note_id=notes.id),
          JSON_UNQUOTE(JSON_EXTRACT(knowledge_points, '$[0]')), '') COLLATE utf8mb4_bin
        """;
    private final JdbcTemplate db;
    LibraryCatalog(JdbcTemplate db) { this.db = db; }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        db.update("""
            INSERT INTO library_nodes(id,student_id,subject,kind)
            SELECT UUID(), s.student_id, s.subject, 'book' FROM (
              SELECT student_id,subject FROM notes WHERE draft=0
              UNION SELECT student_id,subject FROM notebook_sections
            ) s LEFT JOIN library_nodes b ON b.student_id=s.student_id AND b.subject=s.subject AND b.kind='book'
            WHERE b.id IS NULL
            """);
        db.update("""
            INSERT INTO library_nodes(id,student_id,subject,kind,name)
            SELECT UUID(), s.student_id, s.subject, 'folder', s.category FROM (
              SELECT student_id,subject,%s AS category FROM notes WHERE draft=0
              UNION SELECT student_id,subject,name FROM notebook_sections WHERE name<>''
              UNION SELECT student_id,subject,_utf8mb4'' COLLATE utf8mb4_bin FROM library_nodes WHERE kind='book'
            ) s LEFT JOIN library_nodes f ON f.student_id=s.student_id AND f.subject=s.subject
                 AND f.kind='folder' AND f.name=s.category
            WHERE f.id IS NULL
            """.formatted(FOLDER));
        // Keep the initial frequency order even after a note is moved out of a folder.
        db.update("""
            UPDATE library_nodes folder JOIN (
                SELECT f.id,ROW_NUMBER() OVER (
                    PARTITION BY f.student_id,f.subject ORDER BY f.rank_no,c.amount DESC,f.name
                ) - 1 AS position_no
                FROM library_nodes f LEFT JOIN (
                    SELECT student_id,subject,%s AS category,COUNT(*) AS amount
                    FROM notes WHERE draft=0 GROUP BY student_id,subject,category
                ) c ON c.student_id=f.student_id AND c.subject=f.subject AND c.category=f.name
                WHERE f.kind='folder' AND f.name<>''
            ) ranked ON ranked.id=folder.id
            SET folder.rank_no=ranked.position_no
            WHERE folder.rank_no=2147483647
            """.formatted(FOLDER));
    }

    void lock(String student) {
        db.queryForObject("SELECT id FROM students WHERE id=? FOR UPDATE", String.class, student);
    }

    void ensure(String student, String subject, String kind, String name) {
        int created=db.update("""
            INSERT INTO library_nodes(id,student_id,subject,kind,name) VALUES(UUID(),?,?,?,?)
            ON DUPLICATE KEY UPDATE id=library_nodes.id
            """, student, subject, kind, name);
        if (created > 0 && kind.equals("folder") && !name.isEmpty()) {
            db.update("""
                UPDATE library_nodes f JOIN (
                    SELECT COALESCE(MAX(rank_no),-1)+1 AS next_rank FROM library_nodes
                    WHERE student_id=? AND subject=? AND kind='folder' AND rank_no<2147483647
                ) r ON TRUE SET f.rank_no=r.next_rank
                WHERE f.student_id=? AND f.subject=? AND f.kind='folder' AND f.name=? AND f.rank_no=2147483647
                """,student,subject,student,subject,name);
        }
    }

    void include(String student, String subject, String folder) {
        ensure(student, subject, "book", "");
        ensure(student, subject, "folder", "");
        if (!folder.isEmpty()) ensure(student, subject, "folder", folder);
    }

    record Node(String id, String subject, String kind, String name, boolean archived, int revision) {
        boolean book() { return kind.equals("book"); }
    }

    Node node(String student, String id) {
        return db.query("""
            SELECT id,subject,kind,name,archived,revision FROM library_nodes WHERE student_id=? AND id=?
            """, (r,i) -> new Node(r.getString(1),r.getString(2),r.getString(3),r.getString(4),
            r.getBoolean(5),r.getInt(6)), student,id).stream().findFirst().orElseThrow(ApiError::missing);
    }

    String id(String student, String subject, String kind, String name) {
        return db.queryForObject("""
            SELECT id FROM library_nodes WHERE student_id=? AND subject=? AND kind=? AND name=?
            """,String.class,student,subject,kind,name);
    }

    void style(String student, Node n, JsonNode body) {
        int tone = body.path("tone").asInt(-1);
        require(tone>=0 && tone<(n.book()?10:11));
        if (!n.book()) {
            db.update("UPDATE library_nodes SET tone=?,revision=revision+1 WHERE student_id=? AND id=?",
                tone,student,n.id());
            return;
        }
        String design=body.path("design").asText("auto");
        int pattern=body.path("pattern").asInt(0);
        require(List.of("auto","geo","photo").contains(design) && pattern>=0 && pattern<=2);
        String photo=null;
        if ("photo".equals(design)) {
            photo=NoteForm.field(body,"photo",1_600_000);
            require(photo.startsWith("data:image/jpeg;base64,"));
            byte[] bytes;
            try { bytes=Base64.getDecoder().decode(photo.substring(23)); }
            catch (IllegalArgumentException ex) { throw new ApiError(400,"imgError"); }
            try (var in = new javax.imageio.stream.MemoryCacheImageInputStream(new java.io.ByteArrayInputStream(bytes))) {
                var reader=javax.imageio.ImageIO.getImageReadersByFormatName("jpeg").next();
                try {
                    reader.setInput(in);
                    require(reader.getWidth(0)==600 && reader.getHeight(0)==900);
                } finally { reader.dispose(); }
            } catch(java.io.IOException ex) { throw new ApiError(400,"imgError"); }
        }
        db.update("""
            UPDATE library_nodes SET tone=?,design=?,pattern_no=?,photo=?,revision=revision+1
            WHERE student_id=? AND id=?
            """,tone,design,pattern,photo,student,n.id());
    }

    void reorder(String student, Node n, JsonNode order) {
        require(order.isArray() && !order.isEmpty());
        List<String> keys=n.book()
            ? db.queryForList("SELECT id FROM library_nodes WHERE student_id=? AND kind='book' AND archived=0",String.class,student)
            : db.queryForList("SELECT id FROM library_nodes WHERE student_id=? AND kind='folder' AND name<>'' AND subject=?",String.class,student,n.subject());
        var remaining=new HashSet<>(keys);
        if (order.size()!=keys.size()) throw ApiError.stale();
        for(int i=0;i<order.size();i++){
            String key=order.get(i).asText();
            if(!remaining.remove(key)) throw ApiError.stale();
            db.update("UPDATE library_nodes SET rank_no=? WHERE student_id=? AND id=?",i,student,key);
        }
    }

    void changeBook(String student, Node n, String next, boolean remove) {
        require(n.book() && !n.archived());
        String subject=n.subject();
        if (remove) {
            require(db.queryForObject("SELECT COUNT(*) FROM library_nodes WHERE student_id=? AND kind='book' AND archived=0",
                Integer.class,student)>1);
            if (next.isBlank()) {
                require(db.queryForObject("SELECT COUNT(*) FROM notes WHERE student_id=? AND subject=?",Integer.class,student,subject)==0);
            } else {
                Node target=node(student,next);
                require(target.book() && !target.archived() && !target.id().equals(n.id()));
                next=target.subject();
                db.update("""
                    INSERT INTO note_folders(note_id,name) SELECT id,'' FROM notes WHERE student_id=? AND subject=?
                    ON DUPLICATE KEY UPDATE name=''
                    """,student,subject);
            }
            db.update("DELETE FROM notebook_sections WHERE student_id=? AND subject=?",student,subject);
            db.update("DELETE FROM library_nodes WHERE student_id=? AND subject=?",student,subject);
        } else {
            if (subject.equals(next)) return;
            require(next.length()<=12 && next.matches("[\\p{L}\\p{N} ·-]+") && next.matches(".*[\\p{L}\\p{N}].*"));
            if (db.queryForObject("SELECT COUNT(*) FROM library_nodes WHERE student_id=? AND subject=? AND kind='book' AND id<>?",
                Integer.class,student,next,n.id())>0) throw new ApiError(409,"sectionExists");
            db.update("UPDATE library_nodes SET subject=?,revision=revision+1 WHERE student_id=? AND subject=?",next,student,subject);
            db.update("UPDATE notebook_sections SET subject=? WHERE student_id=? AND subject=?",next,student,subject);
        }
        if(!next.isBlank()) db.update("UPDATE notes SET subject=?,version=version+1 WHERE student_id=? AND subject=?",
            next,student,subject);
    }

    void changeFolder(String student, Node n, String next, boolean remove) {
        require(!n.book() && !n.name().isEmpty());
        if(remove){
            Node dest=node(student,next);
            require(!dest.book() && dest.subject().equals(n.subject()) && !dest.id().equals(n.id()));
            next=dest.name();
        }else{
            if(next.equals(n.name()))return;
            require(!next.isBlank() && !next.equals("未分类") && next.length()<=40);
            if(db.queryForObject("SELECT COUNT(*) FROM library_nodes WHERE student_id=? AND subject=? AND kind='folder' AND name=?",
                Integer.class,student,n.subject(),next)>0)throw new ApiError(409,"sectionExists");
        }
        // Freeze the effective assignment, including automatically grouped notes, without rewriting tags.
        var ids=db.queryForList("SELECT id FROM notes WHERE student_id=? AND subject=? AND "+FOLDER+"=? FOR UPDATE",
            String.class,student,n.subject(),n.name());
        for(String id:ids){
            assign(id,next);
            db.update("UPDATE notes SET version=version+1 WHERE student_id=? AND id=?",student,id);
        }
        if(remove){
            db.update("DELETE FROM notebook_sections WHERE student_id=? AND subject=? AND name=?",student,n.subject(),n.name());
            db.update("DELETE FROM library_nodes WHERE student_id=? AND id=?",student,n.id());
        }else{
            db.update("UPDATE notebook_sections SET name=? WHERE student_id=? AND subject=? AND name=?",next,student,n.subject(),n.name());
            db.update("UPDATE library_nodes SET name=?,revision=revision+1 WHERE student_id=? AND id=?",next,student,n.id());
        }
    }

    void assign(String id,String folder){
        if(folder==null)db.update("DELETE FROM note_folders WHERE note_id=?",id);
        else db.update("INSERT INTO note_folders(note_id,name) VALUES(?,?) ON DUPLICATE KEY UPDATE name=?",id,folder,folder);
    }

    String move(String student,Node dest,JsonNode notes){
        require(!dest.book() && notes.isArray() && notes.size()>0 && notes.size()<=500);
        String batch=UUID.randomUUID().toString();
        int moved=0;
        for(JsonNode entry:notes){
            if(moveOne(student,dest,entry,batch,"manual")) moved++;
        }
        return moved==0?"":batch;
    }

    boolean moveOne(String student, Node dest, JsonNode entry, String batch, String source) {
        String id = NoteForm.field(entry, "id", 64);
        int version = entry.path("version").asInt(-1);
        record Prior(int version, String explicit, String effective) {}
        var prior = db.query("""
            SELECT version,(SELECT name FROM note_folders WHERE note_id=notes.id),%s
            FROM notes WHERE student_id=? AND subject=? AND id=? AND draft=0 FOR UPDATE
            """.formatted(FOLDER), (r,k) -> new Prior(r.getInt(1), r.getString(2), r.getString(3)),
            student, dest.subject(), id).stream().findFirst().orElseThrow(ApiError::stale);
        if (prior.version() != version) throw ApiError.stale();
        if (!source.equals("manual")) {
            // A suggestion may never take a question out of a manually chosen topic.
            if ((prior.explicit() != null && !prior.explicit().isEmpty()) ||
                !entry.path("from").isTextual() || !prior.effective().equals(entry.get("from").asText()))
                throw ApiError.stale();
        }
        if (prior.effective().equals(dest.name())) return false;
        String prev = id(student, dest.subject(), "folder", prior.effective());
        db.update("""
            INSERT INTO library_moves(batch_id,note_id,student_id,subject,previous_name,previous_id,target_id,note_version,created_at,source)
            VALUES(?,?,?,?,?,?,?,?,?,?)
            """, batch, id, student, dest.subject(), prior.explicit(), prev, dest.id(), version+1,
            System.currentTimeMillis(), source);
        assign(id, dest.name());
        db.update("UPDATE notes SET version=version+1 WHERE student_id=? AND id=?", student, id);
        return true;
    }

    void undo(String student,String batch){
        record Move(String id,String previous,int version){}
        var rows=db.query("""
            SELECT m.note_id, CASE WHEN m.previous_name IS NULL
                AND p.name=COALESCE(JSON_UNQUOTE(JSON_EXTRACT(n.knowledge_points, '$[0]')), '') COLLATE utf8mb4_bin
                THEN NULL ELSE p.name END, m.note_version
            FROM library_moves m JOIN notes n ON n.id=m.note_id AND n.student_id=m.student_id
            LEFT JOIN library_nodes p ON p.student_id=m.student_id AND p.id=m.previous_id
            WHERE m.student_id=? AND m.batch_id=? AND m.undone=0 AND p.id IS NOT NULL FOR UPDATE
            """,(r,i)->new Move(r.getString(1),r.getString(2),r.getInt(3)),student,batch);
        if(rows.isEmpty()||rows.size()!=db.queryForObject("SELECT COUNT(*) FROM library_moves WHERE student_id=? AND batch_id=?",
            Integer.class,student,batch))throw ApiError.stale();
        for(Move m:rows){
            if(db.update("UPDATE notes SET version=version+1 WHERE student_id=? AND id=? AND version=?",student,m.id(),m.version())!=1)
                throw ApiError.stale();
            assign(m.id(),m.previous());
        }
        // Only remove folders created by this batch if untouched and still empty after the undo.
        var created = db.queryForList("""
            SELECT DISTINCT target_id FROM library_moves
            WHERE student_id=? AND batch_id=? AND source='organize-new'
            """,String.class, student, batch);
        for (String id : created) {
            db.update("""
                DELETE f FROM library_nodes f
                WHERE f.student_id=? AND f.id=? AND f.kind='folder' AND f.revision=1
                AND NOT EXISTS (
                    SELECT 1 FROM notes WHERE student_id=f.student_id AND subject=f.subject AND %s = f.name
                )
                """.formatted(FOLDER), student, id);
        }
        db.update("UPDATE library_moves SET undone=1 WHERE student_id=? AND batch_id=?",student,batch);
    }
}
