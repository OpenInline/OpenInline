// Synthetic programs. Each «...» is a pause while building a new file, not
// a deletion in a completed file. Test only these reviewed reference sources.
const apps = [
  [
    "loglens",
    "Count lines starting with ERROR and a space after trimming.",
    "bufio strings strconv",
    String.raw`s := bufio.«NewScanner(strings.NewReader(input))»
 count := 0
 for s.Scan() {
  if strings.«HasPrefix(strings.TrimSpace(s.Text()), "ERROR ")» {
   count++
  }
 }
 return «strconv.Itoa(count)»`,
    [
      [" ERROR bad\nWARN ERROR bad\nERROR again", "2"],
      ["ERRORS\nerror x", "0"],
    ],
  ],
  [
    "csv-total",
    "Sum valid prices in the last CSV column.",
    "encoding/csv strconv strings",
    `rows, err := csv.«NewReader(strings.NewReader(input)).ReadAll()»
 if err != nil { return "invalid" }
 total := 0
 for _, row := range rows {
  n, err := strconv.«Atoi(row[len(row)-1])»
  if err == nil { total += n }
 }
 return «strconv.Itoa(total)»`,
    [
      ['"A,B",3\nC,5\nD,?', "8"],
      ["A,4\nB", "invalid"],
    ],
  ],
  [
    "json-id",
    "Read the id string from JSON. Return invalid on malformed input.",
    "encoding/json strings",
    `var item struct{ ID string }
 d := json.«NewDecoder(strings.NewReader(input))»
 if err := d.«Decode(&item)»; err != nil { return "invalid" }
 return «item.ID»`,
    [
      ['{"id":"abc"}', "abc"],
      ["{", "invalid"],
    ],
  ],
  [
    "path",
    "Show the cleaned file name without its last extension.",
    "path/filepath strings",
    `name := filepath.«Base(filepath.Clean(input))»
 ext := filepath.«Ext(name)»
 return strings.«TrimSuffix(name, ext)»`,
    [
      ["tmp/../docs/run.v2.md", "run.v2"],
      ["src/tool", "tool"],
    ],
  ],
  [
    "invoice",
    "Calculate a ten percent discount for orders of at least 100 cents.",
    "strconv strings",
    `price, err := strconv.«Atoi(strings.TrimSpace(input))»
 if err != nil || price < 0 { return "invalid" }
 if price >= 100 {
  «price -= price / 10»
 }
 return «strconv.Itoa(price)»`,
    [
      ["100", "90"],
      ["99", "99"],
      ["-1", "invalid"],
    ],
  ],
  [
    "http",
    "Simulate a GET request and report the status of a health endpoint.",
    "net/http net/http/httptest strconv",
    `mux := http.«NewServeMux()»
 mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
  w.«WriteHeader(http.StatusNoContent)»
 })
 w := httptest.NewRecorder()
 mux.ServeHTTP(w, httptest.NewRequest("GET", input, nil))
 return «strconv.Itoa(w.Code)»`,
    [
      ["/health", "204"],
      ["/missing", "404"],
    ],
  ],
  [
    "dedupe",
    "Keep unique lowercase words in order of arrival.",
    "strings",
    `seen := make(map[string]bool)
 var out []string
 for _, word := range strings.«Fields(strings.ToLower(input))» {
  if seen[word] { continue }
  seen[word] = true
  out = «append(out, word)»
 }
 return strings.«Join(out, ",")»`,
    [
      ["A b a A C", "a,b,c"],
      ["  ", ""],
    ],
  ],
  [
    "dates",
    "Convert RFC3339 timestamps to a UTC date.",
    "time strings",
    `t, err := time.«Parse(time.RFC3339, strings.TrimSpace(input))»
 if err != nil { «return "invalid"» }
 return t.«UTC().Format("2006-01-02")»`,
    [
      ["2025-01-01T01:00:00+02:00", "2024-12-31"],
      ["none", "invalid"],
    ],
  ],
  [
    "digest",
    "Print the SHA-256 hex digest of stdin.",
    "crypto/sha256 encoding/hex",
    `h := sha256.«New()»
 h.«Write([]byte(input))»
 return hex.«EncodeToString(h.Sum(nil))»`,
    [
      ["abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"],
      ["", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"],
    ],
  ],
  [
    "query",
    "Extract and trim the first search parameter from a query string.",
    "net/url strings",
    `params, err := url.«ParseQuery(input)»
 if err != nil { «return "invalid"» }
 return strings.«TrimSpace(params.Get("q"))»`,
    [
      ["q=+hello+world&q=second", "hello world"],
      ["q=%xx", "invalid"],
    ],
  ],
];
module.exports = apps.map(([id, goal, imports, body, checks]) => {
  const packages = ["fmt", "io", "os", ...imports.split(" ")]
    .sort()
    .map((s) => '\t"' + s + '"')
    .join("\n");
  const template =
    "package main\n\nimport (\n" +
    packages +
    "\n)\n\nfunc run(input string) string {\n\t" +
    body.replace(/^ +/gm, (m) => "\t".repeat(m.length)) +
    "\n}\n\nfunc main() {\n\tb, err := io.ReadAll(os.Stdin)\n\tif err != nil { os.Exit(1) }\n\tfmt.Print(run(string(b)))\n}\n\n";
  let source = "";
  const steps = [];
  for (const [i, chunk] of template.split(/[«»]/).entries()) {
    if (i % 2)
      steps.push({ id: id + "/" + steps.length, left: source, right: "", expected: chunk });
    source += chunk;
  }
  steps.push({ id: id + "/end", left: source, right: "", expected: "" });
  return { id, goal, source, checks, steps };
});
