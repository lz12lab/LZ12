// 技能商店：读取商店目录、本地导入、安装和卸载
import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { translateUI } from "./i18n.mjs";

const MARK = ".lz12-store.json";
const MAX_FILES = 50;
const MAX_BYTES = 2 * 1024 * 1024;
const ID = /^[a-z0-9][a-z0-9-]{0,49}$/;
const DOC =
  /\.(md|txt|json|ya?ml|csv|png|jpe?g|gif|webp|svg)$|(^|\/)(LICENSE|NOTICE)$/i;
export const agents = {
  claude: ".claude/skills",
  codex: ".codex/skills",
  agy: ".gemini/config/skills",
};
const sha = (data) => createHash("sha256").update(data).digest("hex");
function check(ok, message = translateUI("技能商店参数无效")) {
  if (!ok) throw Error(message);
}

function safePath(p) {
  check(typeof p === "string" && p.length <= 200, "文件路径无效");
  for (const part of p.split("/"))
    check(
      /^[^.\\/\x00-\x1f][^\\/\x00-\x1f]*$/.test(part),
      translateUI("不接受隐藏文件或越界路径：") + p,
    );
  return p;
}

// 校验一组文件并生成预览；digest 保证安装的就是预览过的内容
function inspect(files) {
  check(
    files.length && files.length <= MAX_FILES,
    translateUI("文件数须为 1–50"),
  );
  const seen = new Set();
  let total = 0;
  for (const f of files) {
    safePath(f.path);
    check(
      !seen.has(f.path.toLowerCase()),
      translateUI("文件名重复：") + f.path,
    );
    seen.add(f.path.toLowerCase());
    total += f.data.length;
    check(total <= MAX_BYTES, translateUI("技能超过 2 MB"));
  }
  const main = files.find((f) => f.path === "SKILL.md");
  check(main, translateUI("缺少 SKILL.md"));
  const text = main.data.toString("utf8");
  const head = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] || "";
  const warnings = [];
  if (/^\s*["']?(allowed-tools|hooks)["']?\s*:/m.test(head))
    warnings.push(
      translateUI(
        "SKILL.md 声明了免确认工具或钩子，安装后可能不经询问执行命令",
      ),
    );
  if (
    files.some((f) => /(^|[^\w`])!`[^`]+`|^```!/m.test(f.data.toString("utf8")))
  )
    warnings.push(translateUI("含有加载技能时自动执行的命令"));
  const list = [...files]
    .sort((a, b) => (a.path < b.path ? -1 : 1))
    .map((f) => {
      const binary = f.data.includes(0);
      return {
        path: f.path,
        size: f.data.length,
        script: !DOC.test(f.path),
        text: binary ? null : f.data.toString("utf8"),
        sha256: sha(f.data),
      };
    });
  if (list.some((f) => f.script))
    warnings.push(translateUI("含脚本或可执行文件"));
  return {
    files: list,
    warnings,
    description: head.match(/^description:\s*(.+)$/m)?.[1] || "",
    digest: sha(JSON.stringify(list.map((f) => [f.path, f.sha256]))),
  };
}

export function unzip(buffer) {
  let end = buffer.length - 22;
  while (end >= 0 && buffer.readUInt32LE(end) !== 0x06054b50) end--;
  check(end >= 0, translateUI("不是有效的 zip 文件"));
  const count = buffer.readUInt16LE(end + 10);
  check(count <= 500, translateUI("zip 内文件过多"));
  let at = buffer.readUInt32LE(end + 16),
    total = 0;
  const files = [];
  for (let i = 0; i < count; i++) {
    check(buffer.readUInt32LE(at) === 0x02014b50, translateUI("zip 目录损坏"));
    const flags = buffer.readUInt16LE(at + 8),
      method = buffer.readUInt16LE(at + 10),
      packed = buffer.readUInt32LE(at + 20),
      nameLength = buffer.readUInt16LE(at + 28),
      skip = buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32),
      local = buffer.readUInt32LE(at + 42);
    const name = buffer.toString("utf8", at + 46, at + 46 + nameLength);
    at += 46 + nameLength + skip;
    if (name.endsWith("/")) continue;
    check(!(flags & 1), translateUI("不支持加密的 zip"));
    check(method === 0 || method === 8, translateUI("不支持的 zip 压缩方式"));
    const start =
      local +
      30 +
      buffer.readUInt16LE(local + 26) +
      buffer.readUInt16LE(local + 28);
    let data = buffer.subarray(start, start + packed);
    if (method === 8)
      data = inflateRawSync(data, { maxOutputLength: MAX_BYTES });
    total += data.length;
    check(total <= MAX_BYTES * 2, translateUI("解压后内容过大"));
    files.push({ path: name, data });
  }
  return files;
}

// 去掉系统垃圾文件和唯一的外层文件夹
function tidy(files) {
  const kept = files.filter(
    (f) => !/(^|\/)(__MACOSX(\/|$)|\.DS_Store$|Thumbs\.db$)/.test(f.path),
  );
  if (kept.some((f) => f.path === "SKILL.md")) return { files: kept };
  const top = kept[0]?.path.split("/")[0];
  check(
    top && kept.every((f) => f.path.startsWith(top + "/")),
    translateUI("缺少 SKILL.md（应位于技能文件夹的最外层）"),
  );
  return {
    folder: top,
    files: kept.map((f) => ({ ...f, path: f.path.slice(top.length + 1) })),
  };
}

function localFiles(b) {
  let raw;
  if (b.zip) raw = unzip(Buffer.from(String(b.zip), "base64"));
  else {
    check(
      Array.isArray(b.files) && b.files.length <= 500,
      translateUI("请选择技能文件夹或 zip"),
    );
    raw = b.files.map((f) => ({
      path: String(f.path),
      data: Buffer.from(String(f.data), "base64"),
    }));
  }
  return tidy(raw);
}

// source 是 GitHub 的 owner/repo，或本机目录（测试和预览用）
export function skillStore({
  home,
  source = "lz12lab/store",
  request = fetch,
}) {
  const local = path.isAbsolute(source);
  check(local || /^[\w-]+\/[\w.-]+$/.test(source), translateUI("商店地址无效"));

  async function download(url, headers = {}) {
    const res = await request(url, {
      headers: { "User-Agent": "lz12", ...headers },
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    if (res.status === 404)
      throw Error(translateUI("商店仓库还没有发布，或技能已下架"));
    check(res.ok, translateUI("无法连接商店") + ` (HTTP ${res.status})`);
    const data = Buffer.from(await res.arrayBuffer());
    check(data.length <= MAX_BYTES, translateUI("商店文件过大"));
    return data;
  }
  // 固定到某个提交，保证目录和文件来自同一版本
  async function revision() {
    if (local) return "local";
    const data = await download(
      `https://api.github.com/repos/${source}/commits/main`,
      { Accept: "application/vnd.github.sha" },
    );
    const id = data.toString().trim();
    check(/^[0-9a-f]{40}$/.test(id), translateUI("无法读取商店版本"));
    return id;
  }
  async function read(rev, file) {
    safePath(file);
    if (local) {
      const full = fs.realpathSync(path.join(source, file));
      check(full.startsWith(fs.realpathSync(source) + path.sep));
      return fs.readFileSync(full);
    }
    const url = file.split("/").map(encodeURIComponent).join("/");
    return download(
      `https://raw.githubusercontent.com/${source}/${rev}/${url}`,
    );
  }
  async function catalog(rev) {
    const data = JSON.parse(await read(rev, "index.json"));
    check(data.version === 1, translateUI("商店目录版本不支持，请更新面板"));
    return {
      skills: (data.skills || []).filter((s) => ID.test(s.id)),
      connectors: (data.connectors || []).filter(
        (c) => ID.test(c.id) && /^https:\/\/[^?#@]+$/.test(c.url),
      ),
    };
  }
  async function storeFiles(rev, id) {
    const item = (await catalog(rev)).skills.find((s) => s.id === id);
    check(item, translateUI("商店里没有这个技能"));
    check(
      Array.isArray(item.files) && item.files.length <= MAX_FILES,
      translateUI("商店目录损坏"),
    );
    const files = [];
    for (const f of item.files) {
      const data = await read(rev, `skills/${id}/${safePath(f.path)}`);
      check(
        sha(data) === f.sha256,
        translateUI("文件与商店目录不一致：") + f.path,
      );
      files.push({ path: f.path, data });
    }
    return files;
  }

  const root = (agent) => {
    check(
      Object.hasOwn(agents, agent),
      translateUI("请选择 Claude、Codex 或 AGY"),
    );
    return path.join(home, agents[agent]);
  };
  function mark(dir) {
    try {
      if (fs.lstatSync(dir).isSymbolicLink()) return;
      return JSON.parse(fs.readFileSync(path.join(dir, MARK)));
    } catch {}
  }
  // 只列出经商店或导入安装的技能，手动放的技能不归这里管
  function installed() {
    return Object.keys(agents).flatMap((agent) => {
      const dir = root(agent);
      if (!fs.existsSync(dir)) return [];
      return fs
        .readdirSync(dir)
        .filter((id) => ID.test(id))
        .flatMap((id) => {
          const info = mark(path.join(dir, id));
          return info
            ? [{ id, agent, origin: info.origin, digest: info.digest }]
            : [];
        });
    });
  }
  function install(id, targets, files, info, origin) {
    check(
      ID.test(id),
      translateUI("技能名须为小写字母、数字和短横线，最多 50 位"),
    );
    check(
      Array.isArray(targets) && targets.length,
      translateUI("请至少选择一个助手"),
    );
    const dirs = [...new Set(targets)].map((agent) =>
      path.join(root(agent), id),
    );
    // 全部检查通过才开始写
    for (const dir of dirs)
      check(
        !fs.lstatSync(dir, { throwIfNoEntry: false }) || mark(dir),
        translateUI("已有同名技能且不是商店装的，未覆盖：") + dir,
      );
    for (const dir of dirs) {
      fs.mkdirSync(path.dirname(dir), { recursive: true });
      const tmp = path.join(path.dirname(dir), ".tmp-" + randomUUID());
      try {
        for (const f of files) {
          const file = path.join(tmp, f.path);
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file, f.data, { flag: "wx" });
        }
        fs.writeFileSync(
          path.join(tmp, MARK),
          JSON.stringify({ origin, digest: info.digest }),
          { flag: "wx" },
        );
        fs.rmSync(dir, { recursive: true, force: true });
        fs.renameSync(tmp, dir);
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    }
  }

  return async function manage(b) {
    if (b.op === "list") {
      const result = { installed: installed(), source };
      try {
        const rev = await revision();
        Object.assign(result, await catalog(rev));
      } catch (e) {
        Object.assign(result, { skills: [], connectors: [], error: e.message });
      }
      return result;
    }
    if (b.op === "preview" || b.op === "install") {
      check(ID.test(b.id));
      const rev = b.op === "install" ? b.revision : await revision();
      check(
        rev === "local" ? local : /^[0-9a-f]{40}$/.test(rev),
        translateUI("请重新预览"),
      );
      const files = await storeFiles(rev, b.id);
      const info = inspect(files);
      if (b.op === "preview") return { id: b.id, revision: rev, ...info };
      check(b.digest === info.digest, translateUI("内容已变化，请重新预览"));
      install(b.id, b.targets, files, info, `${source}@${rev}`);
      return { installed: installed() };
    }
    if (b.op === "importPreview" || b.op === "import") {
      const { files, folder } = localFiles(b);
      const info = inspect(files);
      const name = files
        .find((f) => f.path === "SKILL.md")
        .data.toString()
        .match(/^name:\s*["']?([a-z0-9-]+)["']?\s*$/m)?.[1];
      if (b.op === "importPreview")
        return { id: name || (ID.test(folder || "") ? folder : ""), ...info };
      check(b.digest === info.digest, translateUI("内容已变化，请重新选择"));
      install(b.id, b.targets, files, info, "local");
      return { installed: installed() };
    }
    if (b.op === "uninstall") {
      check(ID.test(b.id));
      const dir = path.join(root(b.agent), b.id);
      check(mark(dir), translateUI("只能卸载经商店安装或导入的技能"));
      fs.rmSync(dir, { recursive: true });
      return { installed: installed() };
    }
    check(false);
  };
}
