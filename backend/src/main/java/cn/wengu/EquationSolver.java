package cn.wengu;

import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.*;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/** 本地模式只处理明确的一元整系数方程，不猜测其他学科题目的答案。 */
final class EquationSolver {

    private static final Pattern FORM = Pattern.compile(
        "^([+-]?\\d{0,5})x(\\^2(?:[+-]\\d{0,5}x)?)?([+-]\\d{1,5})?=([+-]?\\d{1,5})$",
        Pattern.CASE_INSENSITIVE
    );

    private static long coefficient(String raw) {
        return switch (raw) {
            case "", "+" -> 1;
            case "-" -> -1;
            default -> Long.parseLong(raw);
        };
    }

    private static String normalize(String text) {
        return text
            .replaceAll("\\s", "")
            .replaceFirst("(?i)^请?(?:求解|解方程|解|solve)[:：]?", "")
            .replaceFirst("[。？?]$", "")
            .replace('＋', '+')
            .replace('－', '-')
            .replace('−', '-')
            .replace('＝', '=')
            .replaceFirst("^\\$\\$(.+)\\$\\$", "$1")
            .replaceFirst("^\\$(.+)\\$", "$1")
            .replace("^{2}", "^2")
            .replace("²", "^2");
    }

    static ObjectNode solve(String text, String wrong, boolean en, boolean alternate) {
        String input = normalize(text);
        var match = FORM.matcher(input);
        if (!match.matches()) throw unsupported();
        long a = coefficient(match.group(1)),
            constant = Long.parseLong(Objects.toString(match.group(3), "0"));
        long rhs = Long.parseLong(match.group(4)),
            c = constant - rhs;
        if (a == 0) throw unsupported();
        String power = match.group(2);
        var roots = new TreeSet<Long>();
        String analysis;
        if (power == null) {
            if (c % a != 0) throw unsupported();
            roots.add(-c / a);
            analysis =
                (en
                    ? "Subtract the constant, then divide by the coefficient."
                    : "两边同时减去常数项，再除以未知数的系数。") +
                "\n\n" +
                a +
                "x = " +
                rhs +
                " − (" +
                constant +
                ") = " +
                -c;
            if (alternate) {
                analysis = (en
                    ? "First divide both sides by the nonzero coefficient, then isolate x."
                    : "先把等式两边同时除以非零系数，再把常数项移到右边。") +
                    "\n\nx + (" + constant + ")/(" + a + ") = (" + rhs + ")/(" + a + ")" +
                    "\n\nx = (" + rhs + " − (" + constant + ")) / (" + a + ")";
            }
        } else {
            long b = power.length() == 2 ? 0 : coefficient(power.substring(2, power.length() - 1));
            long d = b * b - 4 * a * c,
                root = (long) Math.sqrt(d);
            if (
                d < 0 || root * root != d || (-b - root) % (2 * a) != 0 || (-b + root) % (2 * a) != 0
            ) throw unsupported();
            roots.add((-b - root) / (2 * a));
            roots.add((-b + root) / (2 * a));
            analysis =
                (en ? "Use the quadratic formula." : "先求判别式，再代入求根公式。") +
                "\n\nΔ = (" +
                b +
                ")² − 4 × (" +
                a +
                ") × (" +
                c +
                ") = " +
                d +
                "\n\nx = (" +
                -b +
                " ± √" +
                d +
                ") / (" +
                2 * a +
                ")";
            if (alternate) {
                analysis =
                    (en
                        ? "Move all terms to one side and factor."
                        : "把各项移到等号左边，再用因式分解，令每个因式分别为零。") +
                    "\n\n" +
                    (a == 1 ? "" : a + " ") +
                    factor(roots.first()) +
                    factor(roots.last()) +
                    " = 0";
            }
        }
        String answer = roots
            .stream()
            .map(x -> "x = " + x)
            .collect(Collectors.joining(en ? " or " : " 或 "));
        String check = roots
            .stream()
            .map(x -> input.replace("^2", "²").replaceAll("[xX]", "(" + x + ")"))
            .collect(Collectors.joining(en ? ", " : "，"));
        var output = JsonNodeFactory.instance
            .objectNode()
            .put("subject", "数学")
            .put("answerText", answer)
            .put(
                "analysis",
                analysis +
                    "\n\n" +
                    answer +
                    "\n\n" +
                    (en ? "Verify by substitution. " : "代回原式验算，等式成立。") +
                    check
            );
        output
            .putArray("knowledgePoints")
            .add(
                power == null
                    ? en
                        ? "Linear equations"
                        : "一元一次方程"
                    : en
                      ? "Quadratic equations"
                      : "一元二次方程"
            );
        var guesses = Pattern.compile("-?\\d+(?:\\.\\d+)?")
            .matcher(wrong.replaceAll("[−－]", "-").replaceAll("\\s", ""))
            .results()
            .map(m -> m.group())
            .toList();
        boolean signs =
            power != null &&
            guesses.size() == roots.size() &&
            roots.stream().allMatch(x -> x > 0 && guesses.contains("-" + x));
        output.put("errorType", signs ? "概念理解" : "待确认");
        output.put(
            "mistakeAnalysis",
            signs ? (en ? "Check signs when isolating x." : "注意移项时的正负号，x − a = 0 的解是 x = a。") : ""
        );
        return output;
    }

    static ObjectNode followUp(String question, String wrong, String message, boolean en) {
        String prompt = message.toLowerCase(Locale.ROOT);
        var reply = JsonNodeFactory.instance.objectNode();
        boolean alternate = prompt.matches("(?s).*(换|另|different|another).*");
        var solved = solve(question, wrong, en, alternate);
        boolean quadratic = normalize(question).contains("^2");
        String answer = solved.path("answerText").asText();
        if (prompt.matches("(?s).*(类似|同类|练习题|similar|practice).*")) {
            // Use only exercises that this same offline solver can check.
            String exercise = quadratic ? "x² − 7x + 10 = 0" : "3x + 5 = 26";
            if (answer.equals(solve(exercise, "", en, false).path("answerText").asText())) {
                exercise = quadratic ? "x² − 8x + 15 = 0" : "4x − 3 = 17";
            }
            String hint = quadratic
                ? (en ? "Find two numbers with the required sum and product." : "先找两个数，使它们的和与积分别符合一次项和常数项的要求。")
                : (en ? "Isolate the term containing x, then divide." : "先让含 x 的项单独留在左边，再除以它的系数。");
            return reply.put("content", (en ? "Try this equation. " : "试一试这道同类题。") + "\n\n" + exercise + "\n\n" + hint);
        }
        if (prompt.matches("(?s).*(错因|哪里错|错在哪|mistake|wrong).*")) {
            String reason = solved.path("mistakeAnalysis").asText();
            if (!reason.isBlank()) {
                reply.putObject("suggestion").put("mistakeAnalysis", reason);
                return reply.put("content", (en ? "Compare the signs with " : "把你的答案和正确结果对照一下。") + answer);
            }
            String advice = wrong.isBlank()
                ? (en ? "There is no attempt to check yet. " : "你还没填写自己的作答，暂时无法判断具体错因。")
                : (en ? "I cannot locate the exact mistake from the answer alone. " : "仅凭最终答案还无法确定具体错因。");
            return reply.put("content", advice + (en
                ? "Substitute your result into both sides and compare it with " : "试着把你的结果代回原式，检查左右两边是否相等，再对照正确结果。") + answer);
        }
        if (prompt.matches("(?s).*(为什么|为啥|why|原理).*")) {
            String principle = quadratic
                ? (en ? "Completing the square gives $(2ax+b)^2=b^2-4ac$. Taking both square roots explains the plus and minus signs."
                    : "把 $ax^2+bx+c=0$ 配方，得到 $(2ax+b)^2=b^2-4ac$。开平方时要考虑正负两种情况，所以求根公式里有正负号。")
                : (en ? "Adding the same number to both sides or dividing both sides by the same nonzero value preserves equality."
                    : "等式两边同时加减同一个数，或同时除以同一个非零数，等式仍成立。这样就可以在不改变解的前提下把 x 单独放在一边。");
            return reply.put("content", principle + "\n\n" + solved.path("analysis").asText());
        }
        if (alternate) {
            String intro = quadratic ? (en ? "Try factoring." : "还可以用因式分解来求根。")
                : (en ? "Try dividing first." : "也可以先除以未知数的系数。");
            reply.put("content", intro);
            reply.putObject("suggestion").setAll(solved.retain("analysis", "answerText"));
            return reply;
        }
        if (prompt.matches("(?s).*(解答|思路|解题|reasoning|solve).*")) {
            reply.put("content", solved.path("analysis").asText());
            reply.putObject("suggestion").setAll(solved.retain("analysis", "answerText"));
            return reply;
        }
        if (prompt.matches("(?s).*(验算|检查|验证|求解|verify|check|solve).*")) {
            return reply.put("content", solved.path("analysis").asText());
        }
        return reply.put("content", en
            ? "Offline mode supports the equation shortcuts below. Other questions require an AI connection."
            : "本地模式可以验算方程、解释步骤、分析错因或给出同类练习。其他问题需要接入 AI 后再提问。");
    }

    private static String factor(long x) {
        return "(x " + (x < 0 ? "+ " : "− ") + Math.abs(x) + ")";
    }

    private static ApiError unsupported() {
        return new ApiError(422, "localError");
    }
}
