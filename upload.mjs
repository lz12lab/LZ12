import fs from "node:fs";
import path from "node:path";
import { translateUI } from "./i18n.mjs";

// 只放行当前项目内的非隐藏普通文件，避免网页内容诱导助手外传其他资料
export function uploadFile(project, file) {
  if (typeof file !== "string" || !file)
    throw Error(translateUI("请提供要上传的文件路径"));
  const root = fs.realpathSync(project);
  const real = fs.realpathSync(path.resolve(root, file));
  const rel = path.relative(root, real);
  if (!rel || path.isAbsolute(rel) || rel.split(path.sep)[0] === "..")
    throw Error(translateUI("只能上传当前项目里的文件"));
  if (rel.split(path.sep).some((x) => x.startsWith(".")))
    throw Error(translateUI("不能上传隐藏文件"));
  const info = fs.statSync(real);
  if (!info.isFile()) throw Error(translateUI("只能上传普通文件"));
  if (info.size > 50 * 1024 * 1024) throw Error(translateUI("文件超过 50 MB"));
  return { real, rel, size: info.size };
}

// 每次上传都由用户在面板里确认
export async function upload({ request, owner, job, alive, act }) {
  if (!owner?.busy || owner.path !== request.project || !job)
    throw Error(translateUI("只能在进行中的任务里上传文件"));
  const { selector, path: file } = request.arguments || {};
  const found = uploadFile(owner.path, file);
  const page = await act({ type: "location" });
  const url = page.content[0].text;
  const yes = await job.confirmConnector(
    translateUI("上传文件到网站") +
      `: ${found.rel} (${found.size} B) → ${new URL(url).origin}`,
  );
  if (!yes || !alive()) throw Error(translateUI("用户未批准上传"));
  return act({ type: "upload", selector, file: found.real, url });
}
