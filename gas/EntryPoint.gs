/** GAS web app entry points. HTML output is intentionally minimal and uses template escaping. */
function doGet(e) {
  if (e && e.parameter && e.parameter.view === "database") {
    return HtmlService.createTemplateFromFile("AdminDatabasePreview").evaluate()
      .setTitle("DigiClass - Database Admin Utama")
      .addMetaTag("viewport", "width=device-width, initial-scale=1");
  }
  if (e && e.parameter && e.parameter.view === "readiness") {
    return HtmlService.createTemplateFromFile("BackendPreview").evaluate()
      .setTitle("DigiClass - Diagnostik Backend")
      .addMetaTag("viewport", "width=device-width, initial-scale=1");
  }
  return HtmlService.createTemplateFromFile("Index").evaluate()
    .setTitle("DigiClass UMM - Absen")
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}
function include_(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}