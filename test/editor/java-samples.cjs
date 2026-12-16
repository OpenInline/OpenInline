// Create both files before VS Code starts. A delayed creation event during
// the opt-in check can invalidate the first lookup through the file watcher.
module.exports = {
  "Catalog.java":
    'public class Catalog {\n    public String fetchName() { return "private-body"; }\n    public void clear() {}\n}\n|',
  "Client.java": "class Client { String name(Catalog catalog) { return catalog.fe|; } }",
};
