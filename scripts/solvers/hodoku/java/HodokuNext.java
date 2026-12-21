import java.util.*;
import java.util.logging.*;
import sudoku.*;
import solver.*;

public class HodokuNext {
  static String esc(String s) {
    if (s == null) return "";
    StringBuilder b = new StringBuilder();
    for (int i = 0; i < s.length(); i++) {
      char c = s.charAt(i);
      switch (c) {
        case '\\': b.append("\\\\"); break;
        case '"': b.append("\\\""); break;
        case '\n': b.append("\\n"); break;
        case '\r': break;
        case '\t': b.append("\\t"); break;
        default:
          if (c < 0x20) b.append(String.format("\\u%04x", (int) c)); else b.append(c);
      }
    }
    return b.toString();
  }
  static String cell(int idx) { return "r" + (idx / 9 + 1) + "c" + (idx % 9 + 1); }

  /**
   * Structured ALS XY-Wing notation (matches the plugin's `als` layer):
   * groups A/B/C = the three ALS (A/B wings, C hub), rc X (A–C) / Y (B–C),
   * z = common A∩B elimination digits (HoDoKu's fins), targets = HoDoKu's
   * candidatesToDelete grouped by cell. endoFins carry the restricted commons
   * (HoDoKu does not put RCs into SolutionStep.restrictedCommons for XY-Wings):
   * X is the digit whose endoFins sit in A & C, Y the one in B & C.
   * Returns {"supported":false,"reason":...} when the step is not a single-RC
   * XY-Wing our notation can express (e.g. doubly-linked RCs, missing fin data).
   */
  static String alsNotation(SolutionStep st) {
    try {
      List<AlsInSolutionStep> alses = st.getAlses();
      if (alses == null || alses.size() != 3) return "{\"supported\":false,\"reason\":\"expected 3 ALS, got " + (alses == null ? 0 : alses.size()) + "\"}";
      String[] ids = { "A", "B", "C" };
      TreeMap<Integer, TreeSet<Integer>> digitAlses = new TreeMap<Integer, TreeSet<Integer>>();
      List<Candidate> endo = st.getEndoFins();
      if (endo != null) {
        for (Candidate c : endo) {
          int g = -1;
          for (int ai = 0; ai < 3; ai++) {
            if (alses.get(ai).getIndices().contains(Integer.valueOf(c.getIndex()))) { g = ai; break; }
          }
          if (g < 0) return "{\"supported\":false,\"reason\":\"endo fin " + cell(c.getIndex()) + ":" + c.getValue() + " outside the ALS\"}";
          Integer d = Integer.valueOf(c.getValue());
          if (!digitAlses.containsKey(d)) digitAlses.put(d, new TreeSet<Integer>());
          digitAlses.get(d).add(Integer.valueOf(g));
        }
      }
      Integer xDigit = null, yDigit = null;
      for (Map.Entry<Integer, TreeSet<Integer>> e : digitAlses.entrySet()) {
        TreeSet<Integer> groups = e.getValue();
        if (groups.size() == 2 && groups.contains(0) && groups.contains(2)) {
          if (xDigit != null) return "{\"supported\":false,\"reason\":\"more than one A–C restricted common\"}";
          xDigit = e.getKey();
        } else if (groups.size() == 2 && groups.contains(1) && groups.contains(2)) {
          if (yDigit != null) return "{\"supported\":false,\"reason\":\"more than one B–C restricted common\"}";
          yDigit = e.getKey();
        } else {
          return "{\"supported\":false,\"reason\":\"endo fin digit " + e.getKey() + " connects unexpected ALS " + groups + "\"}";
        }
      }
      if (xDigit == null || yDigit == null) return "{\"supported\":false,\"reason\":\"missing X/Y restricted common in endoFins\"}";
      if (xDigit.equals(yDigit)) return "{\"supported\":false,\"reason\":\"X and Y share a digit\"}";
      TreeSet<Integer> zs = new TreeSet<Integer>();
      List<Candidate> fins = st.getFins();
      if (fins != null) for (Candidate c : fins) zs.add(Integer.valueOf(c.getValue()));
      TreeMap<Integer, TreeSet<Integer>> targets = new TreeMap<Integer, TreeSet<Integer>>();
      List<Candidate> dels = st.getCandidatesToDelete();
      if (dels != null) {
        for (Candidate c : dels) {
          Integer idx = Integer.valueOf(c.getIndex());
          if (!targets.containsKey(idx)) targets.put(idx, new TreeSet<Integer>());
          targets.get(idx).add(Integer.valueOf(c.getValue()));
        }
      }
      if (zs.isEmpty()) return "{\"supported\":false,\"reason\":\"no Z fins\"}";
      if (targets.isEmpty()) return "{\"supported\":false,\"reason\":\"no elimination targets\"}";
      for (TreeSet<Integer> ds : targets.values()) for (Integer d : ds) if (!zs.contains(d)) return "{\"supported\":false,\"reason\":\"target digit " + d + " is not a Z fin\"}";
      StringBuilder b = new StringBuilder();
      b.append("{\"type\":\"als-xy-wing\",\"groups\":{");
      for (int ai = 0; ai < 3; ai++) {
        if (ai > 0) b.append(",");
        AlsInSolutionStep als = alses.get(ai);
        b.append("\"").append(ids[ai]).append("\":{\"cells\":[");
        TreeSet<Integer> cells = new TreeSet<Integer>(als.getIndices());
        boolean first = true;
        for (Integer idx : cells) { if (!first) b.append(","); first = false; b.append("\"").append(cell(idx.intValue())).append("\""); }
        b.append("],\"digits\":[");
        TreeSet<Integer> digits = new TreeSet<Integer>(als.getCandidates());
        first = true;
        for (Integer d : digits) { if (!first) b.append(","); first = false; b.append(d); }
        b.append("]}");
      }
      b.append("},\"rc\":[{\"id\":\"X\",\"digit\":").append(xDigit).append(",\"between\":[\"A\",\"C\"]},{\"id\":\"Y\",\"digit\":").append(yDigit).append(",\"between\":[\"B\",\"C\"]}],\"z\":[");
      boolean first = true;
      for (Integer d : zs) { if (!first) b.append(","); first = false; b.append(d); }
      b.append("],\"targets\":[");
      first = true;
      for (Map.Entry<Integer, TreeSet<Integer>> e : targets.entrySet()) {
        if (!first) b.append(","); first = false;
        b.append("{\"cell\":\"").append(cell(e.getKey().intValue())).append("\",\"digits\":[");
        boolean firstD = true;
        for (Integer d : e.getValue()) { if (!firstD) b.append(","); firstD = false; b.append(d); }
        b.append("]}");
      }
      b.append("]}");
      return b.toString();
    } catch (Throwable t) {
      return "{\"supported\":false,\"reason\":\"" + esc(t.toString()) + "\"}";
    }
  }

  public static void main(String[] args) throws Exception {
    String values = null, dels = "", mode = "user";
    for (int i = 0; i < args.length; i++) {
      if (args[i].equals("--values") && i + 1 < args.length) values = args[++i];
      else if (args[i].equals("--dels") && i + 1 < args.length) dels = args[++i];
      else if (args[i].equals("--mode") && i + 1 < args.length) mode = args[++i];
    }
    if (values == null || values.length() != 81) { System.out.println("{\"engine\":\"hodoku\",\"ok\":false,\"error\":\"bad --values\"}"); System.exit(2); }
    Logger.getLogger("").setLevel(Level.WARNING);
    for (Handler h : Logger.getLogger("").getHandlers()) h.setLevel(Level.WARNING);
    Options.resetAll();
    Sudoku2 s = new Sudoku2();
    s.setSudoku(values);
    if ("user".equals(mode) && !dels.isEmpty()) {
      for (String d : dels.split(",")) {
        String c = d.trim(); if (c.isEmpty()) continue;
        int colon = c.indexOf(':');
        int digit = c.charAt(colon + 1) - '0';
        String cellName = c.substring(0, colon);
        int r = cellName.charAt(1) - '0'; int col = cellName.charAt(3) - '0';
        int idx = Sudoku2.getIndex(r - 1, col - 1);
        s.delCandidate(idx, digit);
      }
    }
    SudokuSolver solver = new SudokuSolver();
    solver.setSudoku(s);
    long t0 = System.currentTimeMillis();
    SolutionStep st = null;
    String err = null;
    try { st = solver.getHint(s, false); } catch (Throwable t) { err = t.toString(); }
    long ms = System.currentTimeMillis() - t0;
    StringBuilder sb = new StringBuilder();
    sb.append("{");
    sb.append("\"engine\":\"hodoku\",\"mode\":\"").append(esc(mode)).append("\",");
    sb.append("\"ok\":").append(st != null && err == null).append(",");
    if (err != null) sb.append("\"error\":\"").append(esc(err)).append("\",");
    sb.append("\"status\":\"").append(esc(String.valueOf(s.getStatus()))).append("\",");
    sb.append("\"unsolvedCells\":").append(s.getUnsolvedCellsAnz()).append(",");
    sb.append("\"unsolvedCandidates\":").append(s.getUnsolvedCandidatesAnz()).append(",");
    sb.append("\"ms\":").append(ms).append(",");
    if (st != null) {
      SolutionType type = st.getType();
      StepConfig cfg = SolutionType.getStepConfig(type);
      String diffName = "";
      int score = 0, levelIdx = -1;
      if (cfg != null) { score = cfg.getBaseScore(); levelIdx = cfg.getLevel(); diffName = DifficultyType.values()[levelIdx].toString(); }
      sb.append("\"technique\":\"").append(esc(type.getStepName())).append("\",");
      sb.append("\"techniqueKey\":\"").append(esc(type.name())).append("\",");
      sb.append("\"difficulty\":").append(score).append(",");
      sb.append("\"difficultyLevel\":\"").append(esc(diffName)).append("\",");
      sb.append("\"difficultyIndex\":").append(levelIdx).append(",");
      sb.append("\"eliminations\":[");
      List<Candidate> delsList = st.getCandidatesToDelete();
      boolean first = true;
      for (Candidate c : delsList) { if (!first) sb.append(","); first = false; sb.append("{\"cell\":\"").append(cell(c.getIndex())).append("\",\"digit\":").append(c.getValue()).append("}"); }
      sb.append("],");
      sb.append("\"placements\":[");
      List<Integer> idxs = st.getIndices(); List<Integer> vals = st.getValues();
      boolean placementStep = false;
      try { placementStep = type.isSingle() || type == SolutionType.FORCING_CHAIN_VERITY || type == SolutionType.FORCING_NET_VERITY || type == SolutionType.FULL_HOUSE; } catch (Throwable t) { placementStep = false; }
      first = true;
      if (placementStep) {
        for (int i = 0; i < Math.min(idxs.size(), vals.size()); i++) { if (!first) sb.append(","); first = false; sb.append("{\"cell\":\"").append(cell(idxs.get(i))).append("\",\"digit\":").append(vals.get(i)).append("}"); }
      }
      sb.append("],");
      int chainLen = 0;
      try { chainLen = st.getChainLength(); } catch (Throwable t) { chainLen = 0; }
      sb.append("\"chain\":{\"chainAnz\":").append(st.getChainAnz()).append(",\"chainLength\":").append(chainLen).append(",\"chains\":[");
      first = true;
      List<Chain> chainsList = null;
      try { chainsList = st.getChains(); } catch (Throwable t) { chainsList = null; }
      int chainN = chainsList == null ? 0 : Math.min(st.getChainAnz(), chainsList.size());
      for (int i = 0; i < chainN; i++) {
        Chain ch = chainsList.get(i);
        if (!first) sb.append(","); first = false;
        String str = "";
        try { str = st.getForcingChainString(ch).toString(); } catch (Throwable t) { str = ""; }
        sb.append("{\"index\":").append(i).append(",\"start\":").append(ch.getStart()).append(",\"end\":").append(ch.getEnd()).append(",\"length\":").append(ch.getLength()).append(",\"text\":\"").append(esc(str)).append("\"}");
      }
      sb.append("],\"text\":\"").append(esc(st.toString(2))).append("\"},");
      String alsJson = "null";
      try { if (type == SolutionType.ALS_XY_WING) alsJson = alsNotation(st); } catch (Throwable t) { alsJson = "{\"supported\":false,\"reason\":\"" + esc(t.toString()) + "\"}"; }
      sb.append("\"als\":").append(alsJson).append(",");
      sb.append("\"explanation\":\"").append(esc(st.toString(2))).append("\"");
    } else {
      sb.append("\"technique\":null,\"eliminations\":[],\"placements\":[]");
    }
    sb.append("}");
    System.out.println(sb.toString());
  }
}
