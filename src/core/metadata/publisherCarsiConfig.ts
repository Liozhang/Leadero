/**
 * CARSI SP-init 出版商配置（从 scansci-pdf publisher_carsi.json 移植）。
 *
 * CARSI 是 SP-init（从出版商 institutional-login 页起步）：
 * 出版商 WAYF/DS 端点 → 选机构 → 学校 IdP → 回出版商域。
 * 每家需要 loginUrl（起步端点）+ domains（登录成功后回到的域，
 * 供 detectLoginSuccess / extractCookieHost 用）+ doiPrefixes（DOI 路由）。
 *
 * loginUrl/domains 取值来自 scansci-pdf publisher_carsi.json，未做编造。
 * doiPrefixes 参考 PUBLISHER_PROFILES。
 */

export interface CarsiPublisherConfig {
  doiPrefixes: string[];
  /** SP-init: 出版商 institutional-login/WAYF 端点 */
  loginUrl: string;
  /** 登录成功后回到的出版商域（detectLoginSuccess + extractCookieHost 用） */
  domains: string[];
}

/**
 * 8 家主流出版商 CARSI 配置（scansci publisher_carsi.json 全量移植）。
 * Springer 与 Nature 在 scansci 中分别列为独立条目（不同 login_url），
 * 故保留两条配置，共享 nature.com 域。
 */
export const CARSI_PUBLISHER_CONFIGS: CarsiPublisherConfig[] = [
  {
    // Elsevier / ScienceDirect
    doiPrefixes: ["10.1016"],
    loginUrl: "https://www.sciencedirect.com/user/institution/login",
    domains: ["sciencedirect.com", "elsevier.com"],
  },
  {
    // Springer (link.springer.com)
    doiPrefixes: ["10.1007"],
    loginUrl: "https://link.springer.com/institutional-login",
    domains: ["link.springer.com", "springer.com"],
  },
  {
    // Wiley Online Library
    doiPrefixes: ["10.1002", "10.1111"],
    loginUrl: "https://onlinelibrary.wiley.com/institutional-login",
    domains: ["onlinelibrary.wiley.com"],
  },
  {
    // IEEE Xplore（loginUrl 是 WAYF 端点，非直登）
    doiPrefixes: ["10.1109"],
    loginUrl: "https://ieeexplore.ieee.org/servlet/wayf.jsp",
    domains: ["ieeexplore.ieee.org"],
  },
  {
    // Taylor & Francis
    doiPrefixes: ["10.1080"],
    loginUrl: "https://www.tandfonline.com/institutional-login",
    domains: ["tandfonline.com"],
  },
  {
    // ASCE Library（loginUrl 是 showLogin 重定向到 WAYF）
    doiPrefixes: ["10.1061"],
    loginUrl: "https://ascelibrary.org/action/showLogin?redirectUri=/",
    domains: ["ascelibrary.org"],
  },
  {
    // Nature（独立 IdP 入口，scansci 单列）
    doiPrefixes: ["10.1038"],
    loginUrl: "https://www.nature.com/institutional-login",
    domains: ["nature.com"],
  },
  {
    // SAGE Journals
    doiPrefixes: ["10.1177"],
    loginUrl: "https://journals.sagepub.com/action/showLogin?redirectUri=/",
    domains: ["journals.sagepub.com", "sagepub.com", "sage.cnpereading.com"],
  },
];

/**
 * 按 DOI prefix 查 CARSI 配置，未知返回 null。
 * 取 doi 中第一个 `/` 前的部分作为 prefix（如 "10.1016/j.cell..." → "10.1016"）。
 */
export function findCarsiConfig(doi: string): CarsiPublisherConfig | null {
  const prefix = doi.split("/")[0];
  return (
    CARSI_PUBLISHER_CONFIGS.find((c) => c.doiPrefixes.includes(prefix)) ?? null
  );
}
