// 공개 저장소에 올리면 안 되는 것과 깨진 화면을 찾는다. 찾은 내용은 가려서, 파일 이름과 줄 번호만 보여 준다.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import vm from "node:vm";

const errors = [];
const fail = (file, why) => errors.push(`✗ ${file}: ${why}`);
const read = (f) => readFileSync(f, "utf8");
const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" })
  .split("\0").filter((f) => f && existsSync(f)).map((f) => f.normalize("NFC"));
if (!files.includes("index.html")) fail("index.html", "파일이 없어요");

// 1. 올려도 되는 종류의 파일만 (엑셀·한글·압축·.env 같은 것은 막는다)
const KINDS = /(\.(html|js|mjs|css|jpg|png|svg|md|sh|yml)|^\.nojekyll|^\.gitignore|^scripts\/가상예시\.txt)$/;
for (const f of files) {
  if (!KINDS.test(f)) fail(f, "올리기로 정한 종류의 파일이 아니에요");
  if (/생기부_초안_생성기/.test(f)) fail(f, "공개용이 아닌 원본 파일 이름이에요");
}

// 2. 예시 칸은 승인한 가상 예시와 글자까지 같아야 한다
const approved = read("scripts/가상예시.txt").trim();
const slots = [...read("index.html").matchAll(/id="def-examples"[^>]*>([\s\S]*?)<\/script>/g)];
if (slots.length !== 1) fail("index.html", `예시 칸이 1개여야 하는데 ${slots.length}개예요`);
else if (slots[0][1].trim() !== approved) fail("index.html", "예시가 승인한 가상 예시와 달라요. 실제 학생 기록일 수 있어요");

// 3. 열쇠와 개인정보 모양
const SECRETS = [
  ["AI 회사 열쇠", /sk-[A-Za-z0-9_-]{20,}|AIza[\w-]{30,}/],
  ["깃허브 열쇠", /gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}/],
  ["비밀 열쇠 파일", /-----BEGIN [A-Z ]*PRIVATE KEY/],
  ["주민등록번호 모양", /(?<!\d)\d{6}-[1-4]\d{6}(?!\d)/],
  ["휴대폰 번호 모양", /(?<!\d)01[016789][- ]?\d{3,4}[- ]?\d{4}(?!\d)/],
  ["학교 계정", /[\w.]+@[\w.]*sen\.hs\.kr/],
  ["학번 모양(견본 10101은 괜찮음)", /(?<![\d.,#])(?!10101)[1-3](0[1-9]|1[0-5])(0[1-9]|[12]\d|3\d)(?!\d|\.\d|,\d{3})/],
];
const texts = files.filter((f) => !/\.(jpg|png)$/.test(f) && f !== "teams-js.min.js");
for (const f of texts) read(f).split("\n").forEach((line, i) => {
  for (const [name, re] of SECRETS) if (re.test(line)) fail(`${f} ${i + 1}번째 줄`, name);
});

// 4. 학생 자료를 다루는 화면이라, 정해 둔 주소 말고는 연결하지 못하게 한다
const HOSTS = new Set(["api.anthropic.com", "api.openai.com", "generativelanguage.googleapis.com",
  "claude-balance.gpchoi91.workers.dev", "sgb-relay.gpchoi91.workers.dev", "gpchoi91.github.io",
  "cdnjs.cloudflare.com", "cdn.jsdelivr.net", "raw.githubusercontent.com",
  "console.anthropic.com", "dash.cloudflare.com", "cache.local",
  "login.microsoftonline.com", "graph.microsoft.com"]);
const html = files.filter((f) => f.endsWith(".html"));
for (const f of html) {
  const s = read(f);
  for (const [, host] of s.matchAll(/(?:https?|wss?)(?::\/\/|%3A%2F%2F)([\w-]+(?:\.[\w-]+)+)/gi))
    if (!HOSTS.has(host)) fail(f, `처음 보는 주소예요: ${host}`);
  // 5. 화면 코드가 문법에 맞고, 안에서 부르는 파일이 실제로 있는지
  for (const [, attr, code] of s.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (/\bsrc=|type="text\/plain"/.test(attr)) continue;
    try { new vm.Script(code); } catch (e) { fail(f, `화면 코드 문법 오류: ${e.message}`); }
  }
  for (const [, path] of s.matchAll(/(?:src|href)="https:\/\/gpchoi91\.github\.io\/sgb-tool\/([^"?#]*)/g))
    if (!existsSync(path === "" || path.endsWith("/") ? path + "index.html" : path)) fail(f, `없는 파일을 불러요: ${path}`);
}

// 6. NEIS 바이트 세기: 한글 3, 영어·숫자·띄어쓰기 1, 줄바꿈 2
for (const f of ["index.html", "calc/index.html"]) {
  const fn = read(f).match(/^function neisBytes\(s\)\{.*$/m);
  if (!fn) { fail(f, "바이트 세는 기능을 못 찾았어요"); continue; }
  try {
    const count = vm.runInNewContext(`${fn[0]};neisBytes`, {}, { timeout: 1000 });
    for (const [text, want] of [["가", 3], ["a1 ", 3], ["가\n나", 8], ["", 0]])
      if (count(text) !== want) fail(f, `바이트를 잘못 세요: ${JSON.stringify(text)}는 ${want}인데 ${count(text)}`);
  } catch (e) { fail(f, `바이트 세는 기능 오류: ${e.message}`); }
}

if (errors.length) { console.error([...new Set(errors)].join("\n") + `\n점검 실패`); process.exit(1); }
console.log(`점검 통과: 파일 ${files.length}개`);
