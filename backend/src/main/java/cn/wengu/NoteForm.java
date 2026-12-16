package cn.wengu;

import static cn.wengu.ApiError.require;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.*;
import java.util.regex.Pattern;

record NoteForm(
    String subject,
    String questionText,
    String wrongAnswerText,
    String answerText,
    String mistakeAnalysis,
    String analysis,
    String errorType,
    List<String> knowledgePoints,
    String userNotes,
    String source,
    String originalImageUrl
) {
    static final List<String> SUBJECTS = List.of(
        "数学",
        "英语",
        "物理",
        "语文",
        "化学",
        "生物",
        "历史",
        "地理",
        "政治",
        "科学",
        "其他"
    );
    static final List<String> ERRORS = List.of(
        "概念理解",
        "审题疏忽",
        "计算错误",
        "方法不当",
        "其他",
        "待确认"
    );
    private static final Pattern IMAGE = Pattern.compile(
        "^data:image/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/]+=*\\z"
    );

    static String field(JsonNode obj, String key, int limit) {
        var v = obj.path(key);
        require(v.isMissingNode() || v.isTextual() || v.isNull());
        String s = v.asText("").strip();
        if (s.length() > limit) throw new ApiError(400, "tooLong");
        return s;
    }

    static String image(JsonNode obj) {
        String img = field(obj, "originalImageUrl", 9_000_000);
        if (!img.isEmpty() && !IMAGE.matcher(img).matches()) throw new ApiError(400, "imgError");
        return img;
    }

    static NoteForm parse(JsonNode obj) {
        String subject = field(obj, "subject", 40);
        String question = field(obj, "questionText", 20000);
        require(SUBJECTS.contains(subject) && !question.isBlank());
        String cause = field(obj, "errorType", 100);
        var tags = obj.path("knowledgePoints");
        require(tags.isMissingNode() || (tags.isArray() && tags.size() <= 50));
        Set<String> unique = new LinkedHashSet<>();
        for (JsonNode tag : tags) {
            require(tag.isTextual() && tag.asText().length() <= 200);
            if (!tag.asText().isBlank()) unique.add(tag.asText().strip());
        }
        return new NoteForm(
            subject,
            question,
            field(obj, "wrongAnswerText", 20000),
            field(obj, "answerText", 20000),
            field(obj, "mistakeAnalysis", 50000),
            field(obj, "analysis", 50000),
            cause.isEmpty() ? "待确认" : cause,
            List.copyOf(unique),
            field(obj, "userNotes", 10000),
            field(obj, "source", 512),
            image(obj)
        );
    }
}
