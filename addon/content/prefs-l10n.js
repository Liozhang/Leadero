// Register preferences FTL before translateFragment runs.
// This file is loaded via Zotero.PreferencePanes.register({ scripts: [...] })
// which executes synchronously before _parseXHTMLToFragment and translateFragment.
MozXULElement.insertFTLIfNeeded("leadero-preferences.ftl");
