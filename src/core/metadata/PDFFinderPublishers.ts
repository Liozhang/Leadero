import { verifyPdfUrl, type PDFFinderResult } from "./types";

export type PublisherAccess = "oa_only" | "mixed" | "subscription_only";

export interface PublisherProfile {
  name: string;
  doiPrefixes: string[];
  pdfUrlTemplates: string[];
  access: PublisherAccess;
  needsArnumber?: boolean;
}

/**
 * 18 出版商路由表（OA/订阅标注）。
 * - oa_only: 全 OA，匿名直链即可（PLOS/Frontiers/MDPI）
 * - mixed: 含 Hybrid OA，匿名对 OA 子集可能有效
 * - subscription_only: 主体订阅内容，匿名对非 OA 恒失败，需机构 cookie（P0-B）
 */
export const PUBLISHER_PROFILES: PublisherProfile[] = [
  // —— 全 OA ——
  {
    name: "PLOS",
    doiPrefixes: ["10.1371"],
    access: "oa_only",
    pdfUrlTemplates: ["https://journals.plos.org/{doi_suffix}/pdf"],
  },
  {
    name: "Frontiers",
    doiPrefixes: ["10.3389"],
    access: "oa_only",
    pdfUrlTemplates: ["https://www.frontiersin.org/articles/{doi}/pdf"],
  },
  {
    name: "MDPI",
    doiPrefixes: ["10.3390"],
    access: "oa_only",
    pdfUrlTemplates: ["https://www.mdpi.com/{doi_suffix}/pdf"],
  },
  // —— 订阅型 ——
  {
    name: "Nature",
    doiPrefixes: ["10.1038"],
    access: "subscription_only",
    pdfUrlTemplates: ["https://www.nature.com/articles/{doi_suffix}.pdf"],
  },
  {
    name: "Science",
    doiPrefixes: ["10.1126"],
    access: "subscription_only",
    pdfUrlTemplates: ["https://www.science.org/doi/pdf/{doi}"],
  },
  {
    name: "IEEE",
    doiPrefixes: ["10.1109"],
    access: "subscription_only",
    needsArnumber: true,
    pdfUrlTemplates: [
      "https://ieeexplore.ieee.org/stamp/stampPDF/getPDF.jsp?arnumber={arnumber}",
    ],
  },
  {
    name: "Wiley",
    doiPrefixes: ["10.1002", "10.1111"],
    access: "subscription_only",
    pdfUrlTemplates: ["https://onlinelibrary.wiley.com/doi/pdfdirect/{doi}"],
  },
  {
    name: "Springer",
    doiPrefixes: ["10.1007"],
    access: "mixed",
    pdfUrlTemplates: ["https://link.springer.com/content/pdf/{doi_quoted}.pdf"],
  },
  {
    name: "Elsevier",
    doiPrefixes: ["10.1016"],
    access: "subscription_only",
    pdfUrlTemplates: [
      "https://www.sciencedirect.com/science/article/pii/{doi_suffix}/pdfft",
    ],
  },
  {
    name: "ACS",
    doiPrefixes: ["10.1021"],
    access: "subscription_only",
    pdfUrlTemplates: ["https://pubs.acs.org/doi/pdf/{doi}"],
  },
  {
    name: "RSC",
    doiPrefixes: ["10.1039"],
    access: "subscription_only",
    pdfUrlTemplates: ["https://pubs.rsc.org/en/content/articlepdf/{doi}"],
  },
  {
    name: "IOP",
    doiPrefixes: ["10.1088", "10.1143"],
    access: "subscription_only",
    pdfUrlTemplates: ["https://iopscience.iop.org/article/{doi}/pdf"],
  },
  {
    name: "APS",
    doiPrefixes: ["10.1103"],
    access: "subscription_only",
    pdfUrlTemplates: ["https://link.aps.org/pdf/{doi}"],
  },
  {
    name: "ACM",
    doiPrefixes: ["10.1145", "10.5555"],
    access: "subscription_only",
    pdfUrlTemplates: ["https://dl.acm.org/doi/pdf/{doi}"],
  },
  {
    name: "Oxford",
    doiPrefixes: ["10.1093"],
    access: "mixed",
    pdfUrlTemplates: ["https://academic.oup.com/doi/pdf/{doi}"],
  },
  {
    name: "AIP",
    doiPrefixes: ["10.1063", "10.1116"],
    access: "subscription_only",
    pdfUrlTemplates: ["https://pubs.aip.org/doi/pdf/{doi}"],
  },
  {
    name: "PNAS",
    doiPrefixes: ["10.1073"],
    access: "mixed",
    pdfUrlTemplates: ["https://www.pnas.org/doi/pdf/{doi}?download=true"],
  },
  {
    name: "Royal Society",
    doiPrefixes: ["10.1098"],
    access: "mixed",
    pdfUrlTemplates: ["https://royalsocietypublishing.org/doi/pdf/{doi}"],
  },
];

/** 按 DOI prefix 查出版商 profile，未知返回 null。 */
export function findPublisherProfile(doi: string): PublisherProfile | null {
  const prefix = doi.split("/")[0];
  return PUBLISHER_PROFILES.find((p) => p.doiPrefixes.includes(prefix)) ?? null;
}

/**
 * 构造出版商 PDF URL。替换 4 个占位符：{doi}/{doi_quoted}/{doi_suffix}/{arnumber}。
 * String.replace 字面精确匹配，4 个占位符互不冲突，替换顺序无关。
 */
export function buildPublisherUrl(
  template: string,
  doi: string,
  arnumber?: string,
): string {
  const suffix = doi.split("/").slice(1).join("/");
  return template
    .replace("{doi_quoted}", encodeURIComponent(doi))
    .replace("{doi_suffix}", suffix)
    .replace("{doi}", doi)
    .replace("{arnumber}", arnumber ?? "");
}

/**
 * IEEE 专用：DOI → arnumber 解析。
 * DOI 与 arnumber 无算法映射，通过 doi.org 重定向到 ieeexplore 文章页提取数字 arnumber。
 * 失败返回 undefined（调用方跳过 IEEE）。
 */
export async function resolveArnumber(
  doi: string,
): Promise<string | undefined> {
  try {
    const resp = await Zotero.HTTP.request("GET", `https://doi.org/${doi}`, {
      timeout: 10000,
      // Zotero.HTTP.request 默认跟随重定向，finalUrl 是落地 URL
    } as any);
    const finalUrl: string =
      (resp as any).finalUrl || (resp as any).responseURL || "";
    const m = finalUrl.match(
      /ieeexplore\.ieee\.org\/(?:document|stamp\/stamp)\D*(\d+)/,
    );
    return m?.[1];
  } catch (e) {
    Zotero.debug("[Leadero] src\core\metadata\PDFFinderPublishers: " + e);
    return undefined;
  }
}

export interface PublisherDirectOptions {
  /** 机构登录 cookie context（P0-B InstitutionalLoginManager 注入）；undefined = 匿名 */
  userContextId?: number;
}

/**
 * 18 出版商直链 PDF 查找。
 * - 按 DOI prefix 路由到出版商 profile
 * - IEEE 先解析 arnumber（needsArnumber）
 * - 遍历 pdfUrlTemplates，verifyPdfUrl 验证通过即返回
 * - opts.userContextId 透传给 verifyPdfUrl（机构访问付费墙）
 * 全部失败/未知 prefix 返回 null。
 */
export async function tryPublisherDirect(
  doi: string,
  opts?: PublisherDirectOptions,
): Promise<PDFFinderResult | null> {
  const profile = findPublisherProfile(doi);
  if (!profile) return null;

  let arnumber: string | undefined;
  if (profile.needsArnumber) {
    arnumber = await resolveArnumber(doi).catch(() => undefined);
    if (!arnumber) return null; // arnumber 解析失败，跳过该出版商
  }

  for (const template of profile.pdfUrlTemplates) {
    const url = buildPublisherUrl(template, doi, arnumber);
    try {
      const valid = await verifyPdfUrl(url, opts?.userContextId);
      if (valid) return { url, source: profile.name };
    } catch (e) {
      Zotero.debug("[Leadero] src\core\metadata\PDFFinderPublishers: " + e);
      // 单模板失败，尝试下一个
    }
  }
  return null;
}
