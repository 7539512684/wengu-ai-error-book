package cn.wengu;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.*;
import java.util.regex.Pattern;

/** Local suggestions are intentionally conservative. A blank choice asks for manual review. */
final class TopicSuggestions {
    record Choice(String folder, String reason) {}
    record Question(String id, int version, String text, List<String> tags, String from) {}

    private record Topic(String name, Pattern words) {
        Topic(String name, String words) { this(name, Pattern.compile(words, Pattern.CASE_INSENSITIVE)); }
    }

    private static final Map<String,List<Topic>> TOPICS = Map.of(
        "数学", List.of(
            new Topic("概率", "概率|抽样|放回|摸球|骰子|随机事件|样本空间|独立事件"),
            new Topic("数列", "数列|公差|公比|前\\s*[nＮ]\\s*项"),
            new Topic("函数", "函数|斜率|顶点式|抛物线|单调性|定义域|值域"),
            new Topic("方程", "方程|解下列|解[：: ]*x|[0-9x]+\\s*x\\s*[+−-].*="),
            new Topic("几何", "三角形|勾股|圆周角|圆心角|平行四边形|全等|相似比|几何"),
            new Topic("代数", "因式分解|整式|分式|平方差|不等式|根式|配方法|多项式"),
            new Topic("统计", "中位数|平均数|众数|方差|统计图")
        ),
        "英语", List.of(
            new Topic("语法", "主谓一致|时态|被动语态|定语从句|非谓语|虚拟语气|冠词|介词|倒装句"),
            new Topic("词汇", "词汇|短语|同义词|固定搭配|词义辨析|拼写"),
            new Topic("阅读理解", "阅读理解|main idea|according to the (passage|text)")
        ),
        "物理", List.of(
            new Topic("力学", "速度|速率|动量|重力|加速度|摩擦力|弹力|牛顿|动能|势能|匀速"),
            new Topic("电学", "电压|电流|电阻|电路|欧姆|焦耳定律|电功率"),
            new Topic("光学", "折射|反射|透镜|光路"), new Topic("热学", "比热容|热量|热值")
        ),
        "化学", List.of(
            new Topic("溶液", "溶质|溶液|溶剂|浓度|溶解度"),
            new Topic("化学反应", "方程式|配平|氧化还原|化合反应|分解反应|置换反应"),
            new Topic("物质结构", "原子|分子|电子层|元素周期|化学键")
        ),
        "语文", List.of(
            new Topic("修辞手法", "反问|设问|比喻|拟人|排比|夸张|修辞"),
            new Topic("文言文", "文言文|通假字|古今异义|一词多义"),
            new Topic("基础知识", "病句|错别字|字音|字形|成语")
        ),
        "地理", List.of(
            new Topic("地球运动", "时区|区时|经度|地方时|自转|公转|昼夜"),
            new Topic("气候", "降水|气温|季风|气候|洋流")
        )
    );

    static boolean validName(String name) {
        return !name.isBlank() && !name.equals("未分类") && !name.equalsIgnoreCase("Unfiled")
            && name.length() <= 40 && name.codePoints().noneMatch(Character::isISOControl);
    }

    static Choice local(String subject, Question q, List<String> folders, boolean en) {
        String evidence = String.join(" ", q.tags()) + " " + q.text();
        for (var topic : TOPICS.getOrDefault(subject, List.of())) {
            var match = topic.words().matcher(evidence);
            if (!match.find()) continue;
            String destination = folders.contains(topic.name()) ? topic.name() : folders.stream()
                .filter(f -> !f.equals(q.from()) && f.contains(topic.name()) && f.length() <= 12)
                .filter(f -> f.startsWith(topic.name()+"与") || f.endsWith("与"+topic.name()))
                .findFirst().orElse(topic.name());
            return new Choice(destination, en ? "Matched “" + match.group() + "” in the topic or question."
                : "题干或知识点中含有「" + match.group() + "」。");
        }
        // For custom subjects, prefer exact existing tags or folder names found in the text.
        for (String f : folders) {
            if (!f.isEmpty() && !f.equals(q.from()) &&
                (q.tags().contains(f) || (f.length() >= 2 && evidence.contains(f)))) {
                return new Choice(f, en ? "Matches an existing folder." : "与已有知识点「" + f + "」匹配。");
            }
        }
        if (q.from().isEmpty() && !q.tags().isEmpty() && validName(q.tags().get(0)))
            return new Choice(q.tags().get(0), en ? "First saved topic." : "采用这道题的首个知识点。");
        return new Choice("", en ? "Choose a folder or skip this note." : "没有明确匹配，可手动选择或跳过。");
    }

    static List<Choice> decode(JsonNode result, int size, List<String> folders) {
        JsonNode items = result.path("items");
        if (!items.isArray() || items.size() != size) throw new ApiError(502, "aiError");
        Choice[] choices = new Choice[size];
        for (var item : items) {
            var index = item.path("index");
            int i = index.asInt(-1);
            String folder = item.path("folder").asText("").strip();
            String reason = item.path("reason").asText("").strip();
            if (!index.isIntegralNumber() || !index.canConvertToInt() || i < 0 || i >= size || choices[i] != null
                || !item.path("folder").isTextual() || !item.path("reason").isTextual()
                || (!folder.isEmpty() && !folders.contains(folder) && !validName(folder))
                || reason.isBlank() || reason.length() > 200) throw new ApiError(502, "aiError");
            choices[i] = new Choice(folder, reason);
        }
        return List.of(choices);
    }
}
