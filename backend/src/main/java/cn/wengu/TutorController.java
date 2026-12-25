package cn.wengu;

import static cn.wengu.ApiError.require;
import static cn.wengu.NoteForm.field;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.*;
import java.util.function.Consumer;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/tutor")
class TutorController {

    private final NoteStore store;
    private final DeepSeekClient ai;
    private final JdbcTemplate db;
    private final ObjectMapper mapper;
    private final Throttle throttle;

    TutorController(
        NoteStore store,
        DeepSeekClient ai,
        JdbcTemplate db,
        ObjectMapper mapper,
        Throttle throttle
    ) {
        this.store = store;
        this.ai = ai;
        this.db = db;
        this.mapper = mapper;
        this.throttle = throttle;
    }

    private ObjectNode remote(String student, String action, boolean en, ObjectNode input, String image) {
        return remote(student, action, en, input, image, null);
    }

    private void guard(String student) {
        if (!ai.enabled()) throw new ApiError(503, "unconfigured");
        if (
            !Boolean.TRUE.equals(
                db.queryForObject("SELECT ai_consent FROM students WHERE id=?", Boolean.class, student)
            )
        ) throw new ApiError(403, "consentNeeded");
        throttle.hit("ai" + student, 60);
    }

    private ObjectNode remote(
        String student, String action, boolean en, ObjectNode input, String image, Consumer<String> onText
    ) {
        guard(student);
        return ai.ask(action, en, input, image, onText);
    }

    private String remoteText(String student, String action, boolean en, ObjectNode input, String image) {
        guard(student);
        return ai.askText(action, en, input, image);
    }

    private ObjectNode noteInput(JsonNode note, boolean en) {
        ObjectNode input = mapper.createObjectNode();
        for (String key : List.of(
            "subject",
            "questionText",
            "wrongAnswerText",
            "answerText",
            "analysis",
            "mistakeAnalysis",
            "errorType",
            "knowledgePoints"
        )) if (note.hasNonNull(key)) input.set(key, note.get(key));
        input.put("lang", en ? "en" : "zh");
        return input;
    }

    private static String aiText(JsonNode result, String key, int limit) {
        JsonNode value = result.path(key);
        if (!value.isTextual() || value.asText().isBlank() || value.asText().length() > limit) {
            throw new ApiError(502, "aiError");
        }
        return value.asText().strip();
    }

    @PostMapping("/read")
    Object read(@RequestAttribute String student, @RequestBody JsonNode body) {
        var image = NoteForm.image(body);
        require(!image.isEmpty());
        var result = remote(
            student,
            "read",
            body.path("lang").asText().equals("en"),
            mapper.createObjectNode(),
            image
        );
        String question = field(result, "questionText", 20000);
        if (question.isEmpty()) throw new ApiError(422, "ocrFailed");
        return Map.of("questionText", question, "wrongAnswerText", field(result, "wrongAnswerText", 20000));
    }

    @PostMapping("/solve")
    Object solve(@RequestAttribute String student, @RequestBody JsonNode body) {
        String question = field(body, "questionText", 20000),
            wrong = field(body, "wrongAnswerText", 20000);
        require(!question.isEmpty());
        boolean en = body.path("lang").asText().equals("en");
        String image = NoteForm.image(body);
        ObjectNode input = mapper
            .createObjectNode()
            .put("questionText", question)
            .put("wrongAnswerText", wrong);
        var result = ai.enabled()
            ? remote(student, "solve", en, input, image)
            : EquationSolver.solve(question, wrong, en, false);
        for (String key : List.of(
            "subject",
            "answerText",
            "analysis",
            "mistakeAnalysis",
            "errorType",
            "knowledgePoints"
        )) {
            if (result.hasNonNull(key)) input.set(key, result.get(key));
        }
        if (!NoteForm.ERRORS.contains(input.path("errorType").asText()) || wrong.isEmpty()) input.put(
            "errorType",
            "待确认"
        );
        if (wrong.isEmpty()) input.put("mistakeAnalysis", "");
        if (
            input.path("analysis").asText().isBlank() ||
            input.path("answerText").asText().isBlank() ||
            !NoteForm.SUBJECTS.contains(input.path("subject").asText())
        ) throw new ApiError(502, "aiError");
        // An explicit destination chosen before capture takes priority over the model suggestion.
        if (body.hasNonNull("subject") && !field(body,"subject",40).isBlank()) {
            input.put("subject",field(body,"subject",40));
            if(body.has("folder"))input.set("folder",body.get("folder"));
        }
        input.put("originalImageUrl", image);
        return store.create(student, input, true, !ai.enabled());
    }

    @PostMapping("/{id}/similar")
    Object similar(@RequestAttribute String student, @PathVariable String id, @RequestBody JsonNode body) {
        var note = store.get(student, id);
        String difficulty = body.path("difficulty").asText("");
        require(List.of("easy", "medium", "hard", "harder").contains(difficulty));
        boolean en = body.path("lang").asText("").equals("en");
        ObjectNode input = noteInput(note, en).put("difficulty", difficulty);
        var result = remote(student, "similar", en, input, note.path("originalImageUrl").asText(""));
        String question = aiText(result, "questionText", 20000);
        String answer = aiText(result, "answerText", 20000);
        String analysis = aiText(result, "analysis", 50000);
        var tags = mapper.createArrayNode();
        JsonNode rawTags = result.path("knowledgePoints");
        if (rawTags.isArray()) {
            for (JsonNode tag : rawTags) {
                if (tags.size() >= 50) break;
                if (!tag.isTextual()) continue;
                String value = tag.asText().strip();
                if (!value.isEmpty()) tags.add(value.length() > 200 ? value.substring(0, 200) : value);
            }
        }
        ObjectNode questionNode = mapper
            .createObjectNode()
            .put("difficulty", difficulty)
            .put("questionText", question)
            .put("answerText", answer)
            .put("analysis", analysis);
        questionNode.set("knowledgePoints", tags);
        return Map.of("question", questionNode);
    }

    @PostMapping("/{id}/grade")
    Object grade(@RequestAttribute String student, @PathVariable String id, @RequestBody JsonNode body) {
        store.get(student, id);
        String question = field(body, "questionText", 20000);
        String answer = field(body, "answerText", 20000);
        String analysis = field(body, "analysis", 50000);
        String userAnswer = field(body, "userAnswer", 20000);
        require(!question.isBlank() && !answer.isBlank() && !userAnswer.isBlank());
        String difficulty = field(body, "difficulty", 20);
        require(
            difficulty.isBlank() || List.of("easy", "medium", "hard", "harder").contains(difficulty)
        );
        boolean en = body.path("lang").asText("").equals("en");
        ObjectNode input = mapper
            .createObjectNode()
            .put("questionText", question)
            .put("answerText", answer)
            .put("analysis", analysis)
            .put("userAnswer", userAnswer);
        if (!difficulty.isBlank()) input.put("difficulty", difficulty);
        var result = remote(student, "grade", en, input, "");
        JsonNode rawCorrect = result.path("correct");
        boolean correct;
        if (rawCorrect.isBoolean()) correct = rawCorrect.asBoolean();
        else if (
            rawCorrect.isTextual() &&
            (rawCorrect.asText().equalsIgnoreCase("true") || rawCorrect.asText().equalsIgnoreCase("false"))
        ) correct = Boolean.parseBoolean(rawCorrect.asText());
        else throw new ApiError(502, "aiError");
        String reason = aiText(result, "reason", 2000);
        return Map.of("correct", correct, "reason", reason);
    }

    @PostMapping("/{id}/svg-animation")
    Object svgAnimation(
        @RequestAttribute String student, @PathVariable String id, @RequestBody(required = false) JsonNode body
    ) {
        var note = store.get(student, id);
        boolean en = body != null && body.path("lang").asText("").equals("en");
        boolean regenerate = body != null && body.path("regenerate").asBoolean(false);
        String lang = en ? "en" : "zh";
        if (!regenerate) {
            String cached = store.svgAnimation(student, id, lang);
            if (cached != null && !cached.isBlank()) {
                return Map.of("svgAnimation", cached, "cached", true);
            }
        }
        ObjectNode input = noteInput(note, en);
        String raw = remoteText(student, "svg", en, input, note.path("originalImageUrl").asText(""));
        String svg = SvgSanitizer.sanitize(raw);
        if (svg == null) throw new ApiError(502, "aiError");
        store.saveSvgAnimation(student, id, lang, svg, System.currentTimeMillis());
        return Map.of("svgAnimation", svg, "cached", false);
    }

    @GetMapping("/{id}/svg-animation")
    Object svgAnimation(
        @RequestAttribute String student, @PathVariable String id, @RequestParam(defaultValue = "zh") String lang
    ) {
        store.get(student, id);
        String code = lang.equals("en") ? "en" : "zh";
        String svg = store.svgAnimation(student, id, code);
        return Map.of("svgAnimation", svg == null ? "" : svg);
    }

    @PostMapping("/{id}/chat")
    Object chat(
        @RequestAttribute String student, @PathVariable String id, @RequestBody JsonNode body,
        HttpServletResponse response
    ) throws IOException {
        if (!body.path("stream").asBoolean() || !ai.enabled()) return answer(student, id, body, null);
        try {
            var reply = answer(student, id, body, text -> event(response, "delta", text));
            // Only a complete, persisted turn can expose an actionable suggestion.
            event(response, "done", reply);
        } catch (UncheckedIOException disconnected) {
            throw disconnected.getCause();
        } catch (RuntimeException error) {
            if (!response.isCommitted()) throw error;
            event(response, "error", error instanceof ApiError ? error.getMessage() : "aiError");
        }
        return null;
    }

    private void event(HttpServletResponse response, String type, Object value) {
        try {
            if (!response.isCommitted()) {
                response.setContentType("application/x-ndjson;charset=UTF-8");
                response.setHeader("X-Accel-Buffering", "no");
            }
            var out = response.getOutputStream();
            out.write(mapper.writeValueAsBytes(Map.of(type, value)));
            out.write('\n');
            out.flush();
        } catch (IOException error) {
            throw new UncheckedIOException(error);
        }
    }

    private ObjectNode answer(String student, String id, JsonNode body, Consumer<String> onText) {
        String message = field(body, "message", 4000);
        require(!message.isEmpty());
        boolean en = body.path("lang").asText().equals("en");
        var note = store.get(student, id);
        int version = body.path("version").asInt();
        if (note.path("version").asInt() != version) throw ApiError.stale();
        var reply = mapper.createObjectNode().put("baseVersion", version).put("role", "assistant");
        if (ai.enabled()) {
            ObjectNode input = mapper.createObjectNode();
            for (String key : List.of(
                "subject",
                "questionText",
                "wrongAnswerText",
                "answerText",
                "analysis",
                "mistakeAnalysis"
            ))
                input.set(key, note.get(key));
            var history = input.putArray("history");
            for (var turn : store.history(student, id, 12)) {
                String text = turn.get("content").asText();
                history
                    .addObject()
                    .put("role", turn.get("role").asText())
                    .put("content", text.substring(0, Math.min(4000, text.length())));
            }
            var result = remote(
                student,
                "chat",
                en,
                input.put("message", message),
                note.get("originalImageUrl").asText(),
                onText
            );
            String content = field(result, "content", 50000);
            if (content.isBlank()) throw new ApiError(502, "aiError");
            reply.put("content", content);
            var patch = mapper.createObjectNode();
            for (String key : List.of("analysis", "answerText", "mistakeAnalysis")) {
                String value = field(result.path("suggestion"), key, key.equals("answerText") ? 20000 : 50000);
                if (!value.isBlank()) patch.put(key, value);
            }
            if (!patch.isEmpty()) reply.set("suggestion", patch);
        } else {
            reply.setAll(EquationSolver.followUp(
                note.path("questionText").asText(),
                note.path("wrongAnswerText").asText(),
                message,
                en
            ));
        }
        store.append(student, id, version, message, reply);
        return reply;
    }
}
