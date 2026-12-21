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
      sb.append("\"explanation\":\"").append(esc(st.toString(2))).append("\"");
    } else {
      sb.append("\"technique\":null,\"eliminations\":[],\"placements\":[]");
    }
    sb.append("}");
    System.out.println(sb.toString());
  }
}
