import React, { useEffect, useState } from "react";
import { FileArchive, FolderOpen } from "lucide-react";
import { api } from "./panels";
import { language, translateUI } from "./i18n.mjs";
import "./store.css";

const agents = [
  ["claude", "Claude"],
  ["codex", "Codex"],
  ["agy", "AGY"],
];
const label = Object.fromEntries(agents);
// 商店条目可带英文版标题、简介和分类
const localize = (data) => {
  if (language !== "en") return data;
  const pick = (item) => ({ ...item, ...item.en });
  return {
    ...data,
    skills: data.skills.map(pick),
    connectors: data.connectors.map(pick),
  };
};
const hue = (id) =>
  [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7);

// 只接受内嵌图片；没有图标的技能用首字母色块
function Art({ item }) {
  if (item.icon?.startsWith("data:image/"))
    return <img className="art" src={item.icon} alt="" />;
  return (
    <span
      className="art"
      style={{ background: `hsl(${hue(item.id || "?")} 55% 48%)` }}
    >
      {(item.title || item.name || item.id || "?")[0].toUpperCase()}
    </span>
  );
}

const base64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1] || "");
    reader.onerror = () => reject(Error(translateUI("无法读取文件")));
    reader.readAsDataURL(file);
  });

export default function Store({ cwd, active, changed, openUrl }) {
  const [data, setData] = useState(null),
    [tab, setTab] = useState("skills"),
    [term, setTerm] = useState(""),
    [category, setCategory] = useState(""),
    [fresh, setFresh] = useState(false),
    [preview, setPreview] = useState(null),
    [targets, setTargets] = useState([label[active] ? active : "claude"]),
    [tokens, setTokens] = useState({}),
    [writes, setWrites] = useState({}),
    [busy, setBusy] = useState(false),
    [picked, setPicked] = useState(null),
    [message, setMessage] = useState("");

  async function run(work) {
    setBusy(true);
    setMessage("");
    try {
      await work();
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }
  const call = (op, more) => api("skillStore", { op, ...more });
  useEffect(() => {
    run(async () => setData(localize(await call("list"))));
  }, []);

  function choose(list, zip) {
    if (!list?.length) return;
    run(async () => {
      const files = [...list];
      if (files.reduce((n, f) => n + f.size, 0) > 4 * 1024 * 1024)
        throw Error(translateUI("内容超过大小限制"));
      const payload = zip
        ? { zip: await base64(files[0]) }
        : {
            files: await Promise.all(
              files.map(async (f) => ({
                path: f.webkitRelativePath,
                data: await base64(f),
              })),
            ),
          };
      const result = await call("importPreview", payload);
      setPreview({ ...result, payload });
    });
  }
  const install = () =>
    run(async () => {
      const { id, digest, revision, payload } = preview;
      const result = payload
        ? await call("import", { ...payload, id, digest, targets })
        : await call("install", { id, digest, revision, targets });
      setData({ ...data, installed: result.installed });
      setPreview(null);
      setMessage(translateUI("已安装") + " " + id);
      changed();
    });
  const remove = (item) => {
    if (
      !confirm(translateUI("确认卸载？") + ` ${item.id} (${label[item.agent]})`)
    )
      return;
    run(async () => {
      const result = await call("uninstall", item);
      setData({ ...data, installed: result.installed });
      changed();
    });
  };
  const connect = (c) =>
    run(async () => {
      await api("connectors", {
        path: cwd,
        op: "add",
        kind: "mcp",
        name: c.id.slice(0, 20),
        url: c.url,
        header: c.header,
        token: tokens[c.id] || "",
        write: !!writes[c.id],
      });
      setTokens({ ...tokens, [c.id]: "" });
      setMessage(translateUI("已添加连接器") + " " + c.name);
    });

  const skills = data?.skills || [];
  const named = (id) => skills.find((s) => s.id === id) || { id, name: id };
  const has = (id) => data?.installed.some((s) => s.id === id);
  const open = (s) =>
    run(async () => setPreview(await call("preview", { id: s.id })));
  const show = (key) => {
    setTab(key);
    setCategory("");
    setMessage("");
  };

  if (preview) {
    const item = preview.payload
      ? { id: preview.id, name: preview.id || translateUI("本地技能") }
      : named(preview.id);
    return (
      <div className="store">
        <button
          className="back"
          disabled={busy}
          onClick={() => setPreview(null)}
        >
          {translateUI("‹ 返回")}
        </button>
        <div className="head">
          <Art item={item} />
          <div className="words">
            <b>{item.title || item.name}</b>
            <span>
              {item.summary || (preview.payload ? translateUI("本地导入") : "")}
            </span>
            <button
              className="get main"
              disabled={busy || !preview.id || !targets.length}
              onClick={install}
            >
              {translateUI("确认安装")}
            </button>
          </div>
        </div>
        {preview.payload && (
          <p>
            {translateUI("技能名：")}
            <input
              value={preview.id}
              placeholder={translateUI("小写字母、数字、短横线")}
              onChange={(e) => setPreview({ ...preview, id: e.target.value })}
            />
          </p>
        )}
        <p className="choices">
          {translateUI("安装给：")}
          {agents.map(([key, title]) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={targets.includes(key)}
                onChange={(e) =>
                  setTargets(
                    e.target.checked
                      ? [...targets, key]
                      : targets.filter((t) => t !== key),
                  )
                }
              />
              {title}
            </label>
          ))}
        </p>
        <p role="status">{message}</p>
        {preview.description && (
          <>
            <h4>{translateUI("简介")}</h4>
            <p>{preview.description}</p>
          </>
        )}
        <h4>{translateUI("安装前检查")}</h4>
        <p>
          {translateUI(
            "技能里的文字和脚本会指挥助手在本机执行操作，请确认内容可信。",
          )}
        </p>
        {preview.warnings.map((w) => (
          <p key={w} className="warn" role="alert">
            ⚠️ {w}
          </p>
        ))}
        {preview.files.map((f) => (
          <details key={f.path}>
            <summary>
              {f.path}({f.size} B){f.script ? translateUI("· 脚本/程序") : ""}
            </summary>
            <pre>{f.text ?? translateUI("二进制文件，无法预览")}</pre>
          </details>
        ))}
      </div>
    );
  }

  if (picked)
    return (
      <div className="store">
        <button
          className="back"
          onClick={() => {
            setPicked(null);
            setMessage("");
          }}
        >
          {translateUI("‹ 返回")}
        </button>
        <div className="head">
          <Art item={picked} />
          <div className="words">
            <b>{picked.title || picked.name}</b>
            <span>{picked.summary}</span>
            <button
              className="get main"
              disabled={busy || !cwd}
              onClick={() => connect(picked)}
            >
              {translateUI("添加到本项目")}
            </button>
          </div>
        </div>
        <p role="status">{message}</p>
        <h4>{translateUI("简介")}</h4>
        <p>{picked.description}</p>
        <p>
          <small>{picked.url}</small>
        </p>
        <h4>{translateUI("连接设置")}</h4>
        <input
          type="password"
          autoComplete="off"
          placeholder={translateUI("访问令牌（不需要则留空）")}
          value={tokens[picked.id] || ""}
          onChange={(e) =>
            setTokens({ ...tokens, [picked.id]: e.target.value })
          }
        />
        <p className="choices">
          <label>
            <input
              type="checkbox"
              checked={!!writes[picked.id]}
              onChange={(e) =>
                setWrites({ ...writes, [picked.id]: e.target.checked })
              }
            />
            {translateUI("允许写入")}
          </label>
        </p>
      </div>
    );

  const match = (s) =>
    [
      s.id,
      s.name,
      s.title,
      s.summary,
      s.category,
      s.description,
      ...(s.tags || []),
    ]
      .join(" ")
      .toLowerCase()
      .includes(term.toLowerCase());
  const card = (s, pick, action) => (
    <div key={s.id} className="card">
      <button className="open" disabled={busy} onClick={pick}>
        <Art item={s} />
        <span className="words">
          <b>{s.title || s.name}</b>
          <span>{s.summary || s.description}</span>
          {s.category && <small>{s.category}</small>}
        </span>
      </button>
      <button className="get" disabled={busy} onClick={pick}>
        {action}
      </button>
    </div>
  );
  const listed = (tab === "connectors" ? data?.connectors : skills) || [];
  const categories = [
    ...new Set(listed.map((s) => s.category).filter(Boolean)),
  ];
  const keep = (s) =>
    match(s) &&
    (!category || s.category === category) &&
    !(tab === "skills" && fresh && has(s.id));
  // 搜索或筛选时不放推荐大卡，结果都列在下面
  const featured =
    !term && !category && !fresh && skills.find((s) => s.featured);
  const shown = listed.filter((s) => keep(s) && s.id !== featured?.id);
  return (
    <div className="store">
      <h3>{translateUI("技能商店")}</h3>
      <div className="tabs">
        {[
          ["skills", translateUI("技能")],
          ["connectors", translateUI("连接器")],
          ["installed", translateUI("已安装")],
          ["import", translateUI("本地导入")],
        ].map(([key, title]) => (
          <button
            key={key}
            aria-pressed={tab === key}
            onClick={() => show(key)}
          >
            {title}
          </button>
        ))}
      </div>
      {(tab === "skills" || tab === "connectors") && (
        <>
          <input
            placeholder={translateUI("搜索")}
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
          {categories.length > 0 && (
            <div
              className="filters"
              role="group"
              aria-label={translateUI("筛选")}
            >
              {["", ...categories].map((c) => (
                <button
                  key={c}
                  aria-pressed={category === c}
                  onClick={() => setCategory(c)}
                >
                  {c || translateUI("全部")}
                </button>
              ))}
              {tab === "skills" && (
                <label>
                  <input
                    type="checkbox"
                    checked={fresh}
                    onChange={(e) => setFresh(e.target.checked)}
                  />
                  {translateUI("只看未安装")}
                </label>
              )}
            </div>
          )}
          {data && !shown.length && !featured && (
            <p>{translateUI("没有符合条件的内容。")}</p>
          )}
          {data?.error && <p role="status">{data.error}</p>}
          {!data && <p>{translateUI("正在读取商店…")}</p>}
        </>
      )}
      <p role="status">{message}</p>
      {tab === "skills" && (
        <>
          {featured && (
            <div className="hero">
              <Art item={featured} />
              <div className="words">
                <small>{translateUI("本期推荐")}</small>
                <b>{featured.title || featured.name}</b>
                <span>{featured.summary || featured.description}</span>
              </div>
              <button
                className="get"
                disabled={busy}
                onClick={() => open(featured)}
              >
                {has(featured.id) ? translateUI("已安装") : translateUI("获取")}
              </button>
            </div>
          )}
          <div className="grid">
            {shown.map((s) =>
              card(
                s,
                () => open(s),
                has(s.id) ? translateUI("已安装") : translateUI("获取"),
              ),
            )}
          </div>
        </>
      )}
      {tab === "connectors" && (
        <div className="grid">
          {shown.map((c) =>
            card(
              c,
              () => {
                setPicked(c);
                setMessage("");
              },
              translateUI("添加"),
            ),
          )}
        </div>
      )}
      {tab === "installed" &&
        (data?.installed.length ? (
          <div className="grid">
            {data.installed.map((s) => {
              const item = named(s.id);
              return (
                <div key={s.agent + s.id} className="card">
                  <div className="open">
                    <Art item={item} />
                    <span className="words">
                      <b>{item.title || item.name}</b>
                      <span>
                        {label[s.agent]} ·{" "}
                        {s.origin === "local"
                          ? translateUI("本地导入")
                          : translateUI("商店")}
                      </span>
                    </span>
                  </div>
                  <button
                    className="get"
                    disabled={busy}
                    onClick={() => remove(s)}
                  >
                    {translateUI("卸载")}
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <p>{translateUI("还没有从商店或本地导入的技能。")}</p>
        ))}
      {tab === "import" && (
        <>
          <p>
            {translateUI(
              "只装到这台电脑，不会上传到商店。最大 2 MB、50 个文件。",
            )}
          </p>
          <div className="drops">
            <label className="drop">
              <FileArchive />
              <b>{translateUI("选择 zip")}</b>
              <input
                type="file"
                accept=".zip"
                disabled={busy}
                onChange={(e) => {
                  choose(e.target.files, true);
                  e.target.value = "";
                }}
              />
            </label>
            <label className="drop">
              <FolderOpen />
              <b>{translateUI("选择技能文件夹")}</b>
              <input
                type="file"
                webkitdirectory=""
                disabled={busy}
                onChange={(e) => {
                  choose(e.target.files, false);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
        </>
      )}
      {data && !data.source.startsWith("/") && (
        <button
          className="foot back"
          onClick={() => openUrl("https://github.com/" + data.source)}
        >
          {translateUI("去 GitHub 投稿")}
        </button>
      )}
    </div>
  );
}
