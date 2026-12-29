/** GAS web app entry points. HTML output is intentionally minimal and uses template escaping. */
function doGet() {
  return HtmlService.createTemplateFromFile("Index").evaluate().setTitle("DigiClass UMM - Absen").addMetaTag("viewport","width=device-width, initial-scale=1");
}
function include_(filename) { return HtmlService.createHtmlOutputFromFile(filename).getContent(); }