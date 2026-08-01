const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const pluginRoot = path.join(__dirname, "..");
const manifest = JSON.parse(
  fs.readFileSync(path.join(pluginRoot, "manifest.json"), "utf8"),
);
const updates = JSON.parse(
  fs.readFileSync(path.join(pluginRoot, "updates.json"), "utf8"),
);

test("declares the Zotero 9 manifest fields required by the installer", () => {
  const zotero = manifest.applications?.zotero;
  assert.equal(manifest.manifest_version, 2);
  assert.equal(typeof zotero?.id, "string");
  assert.match(zotero.update_url, /^https:\/\//);
  assert.equal(zotero.strict_min_version, "9.0");
  assert.equal(zotero.strict_max_version, "9.0.*");
});

test("keeps the update manifest aligned with the packaged plugin", () => {
  const id = manifest.applications.zotero.id;
  const release = updates.addons?.[id]?.updates?.[0];
  assert.equal(release?.version, manifest.version);
  assert.ok(release.update_link.endsWith(
    `LiteratureMind-Zotero-${manifest.version}.xpi`,
  ));
  assert.match(release.update_hash, /^sha256:[0-9a-f]{64}$/);
  assert.deepEqual(
    release.applications.zotero,
    {
      strict_min_version: manifest.applications.zotero.strict_min_version,
      strict_max_version: manifest.applications.zotero.strict_max_version,
    },
  );
});

test("ships the custom target picker resources", () => {
  for (const name of ["target-dialog.xhtml", "target-dialog.css", "target-dialog.js"]) {
    assert.equal(
      fs.existsSync(path.join(pluginRoot, "chrome", "content", name)),
      true,
      `${name} should be packaged`,
    );
  }
  const markup = fs.readFileSync(
    path.join(pluginRoot, "chrome", "content", "target-dialog.xhtml"),
    "utf8",
  );
  assert.match(markup, /<window\b/);
  assert.match(
    markup,
    /xmlns="http:\/\/www\.mozilla\.org\/keymaster\/gatekeeper\/there\.is\.only\.xul"/,
  );
  assert.match(markup, /<html:main\b/);
  assert.match(markup, /name="content-mode" value="original"/);
  assert.match(markup, /name="content-mode" value="translation"/);
  assert.match(markup, /name="content-mode" value="bilingual"/);
  assert.match(markup, /id="original-preview"/);
  assert.match(markup, /id="translation-preview"/);
  assert.match(markup, /id="direct-paper"/);
  assert.match(markup, /写入现有文献/);
  assert.doesNotMatch(markup, /不会修改其项目或模块归属/);
  assert.match(markup, /id="entry-type-menu"/);
  assert.match(markup, /id="entry-title"/);
  assert.match(markup, /role="option" data-value="conclusion"/);
  assert.doesNotMatch(markup, /<select id="entry-type">/);

  const styles = fs.readFileSync(
    path.join(pluginRoot, "chrome", "content", "target-dialog.css"),
    "utf8",
  );
  assert.match(styles, /\.destination-bar\[hidden\]\s*\{[^}]*display:\s*none/s);
  assert.match(styles, /\.entry-type-menu\s*\{[^}]*background-color:\s*#fff/s);
  assert.match(styles, /\.entry-type-menu\[hidden\]\s*\{[^}]*display:\s*none/s);
});

test("ships a Zotero preference pane for pairing and fallback token setup", () => {
  for (const name of ["preferences.xhtml", "preferences.css", "preferences.js"]) {
    assert.equal(
      fs.existsSync(path.join(pluginRoot, "chrome", "content", name)),
      true,
      `${name} should be packaged`,
    );
  }
  const source = fs.readFileSync(path.join(pluginRoot, "literature-mind.js"), "utf8");
  assert.match(source, /Zotero\.PreferencePanes\.register/);
  assert.match(source, /preferencesPaneID\s*=\s*await Zotero\.PreferencePanes\.register/);
  assert.match(source, /src:\s*`\$\{rootURI\}chrome\/content\/preferences\.xhtml`/);
  assert.match(source, /scripts:\s*\[`\$\{rootURI\}chrome\/content\/preferences\.js`\]/);
  assert.match(source, /\/v1\/pair/);
  assert.match(source, /\/v1\/session/);

  const preferenceSource = fs.readFileSync(
    path.join(pluginRoot, "chrome", "content", "preferences.js"),
    "utf8",
  );
  const preferenceMarkup = fs.readFileSync(
    path.join(pluginRoot, "chrome", "content", "preferences.xhtml"),
    "utf8",
  );
  assert.match(preferenceSource, /initialized:\s*false/);
  assert.doesNotMatch(preferenceMarkup, /onload=/);
  assert.match(
    preferenceSource,
    /document\.addEventListener\("load",\s*handleLiteratureMindPreferencePaneLoad,\s*true\)/s,
  );
  assert.match(preferenceSource, /event\.target\?\.id\s*!==\s*"literaturemind-preferences"/);
  assert.doesNotMatch(
    preferenceSource,
    /initializeLiteratureMindPreferences\(\);\s*$/,
  );
  assert.doesNotMatch(preferenceSource, /setTimeout\(/);
  assert.match(source, /BRIDGE_REQUEST_TIMEOUT_MS\s*=\s*5000/);
  assert.match(source, /controller\.abort\(\)/);
});
