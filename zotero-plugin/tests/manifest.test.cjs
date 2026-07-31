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
  assert.equal(zotero.strict_min_version, "7.0");
  assert.equal(zotero.strict_max_version, "9.0.*");
});

test("keeps the update manifest aligned with the packaged plugin", () => {
  const id = manifest.applications.zotero.id;
  const release = updates.addons?.[id]?.updates?.[0];
  assert.equal(release?.version, manifest.version);
  assert.ok(release.update_link.endsWith(
    `LiteratureMind-Zotero-${manifest.version}.xpi`,
  ));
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
