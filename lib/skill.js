// The designpanel-guide skill: teaches the agent the panel's numbering
// convention and how to work the three designpanel_* tools, so frame
// references in conversation stay precise ("s2-02 详情页", not "那个
// 详情页"). The same text ships as skills/designpanel/SKILL.md for
// filesystem-based skill discovery.
export const SKILL_NAME = 'designpanel-guide';

export const SKILL_CONTENT = `# 设计面板使用口径（designpanel-guide）

你维护一个「设计面板」项目：一组手机界面画板（frame）排在分层画布上，
画板里的元素（element）可以带 link，点击后跳到另一张画板。
全部读写都走 designpanel_* 工具与面板的导入/导出接口，不要直接改数据文件。

## 编号规矩（铁律）

- 每张画板有一个编号 code，格式 **s<层>-<序号>**，如 s1-01、s2-02、s3-12。
  - **层（layer）**＝从入口出发的跳转层级：第 1 层是入口层（启动页、首页、
    一级页签页等不用经过任何跳转就能到达的画板）；从第 1 层点一次跳到的
    画板是第 2 层，依次类推。
  - **序号（seq）**＝该层之内的顺序，两位数，从 01 起，按画布上从左到右、
    从上到下的阅读顺序编。
- 跟用户提任何画板，一律用「编号＋标题」，如「s2-02 详情页」，
  不要只说标题——同名画板可能不止一张，编号才是唯一引用。
- 编号由数据本身携带（frame.code），工具返回什么就用什么，不要自己推算
  或改写编号。

## 三个工具怎么用

- **designpanel_overview**：看项目全貌——项目名、层级划分、每层画板数、
  全部编号清单。用户问「面板里都有什么」「第几层有哪些页」时先调它。
- **designpanel_search**：找画板。知道编号 → 传 code 精确查（大小写不敏感）；
  只知道名字 → 传 keyword 按标题模糊查。
- **designpanel_board**：看单张画板详情——元素清单、出边跳转（本页哪些
  元素点下去跳到哪张画板）、入边（哪些画板的哪些元素跳进本页）。
  用户问「从首页能去哪」「详情页是从哪跳进来的」时调它。

## 数据与导入导出

- 面板里是**单个项目**：{ id, name, frames: [...] }；frame 带
  id/code/title/layer/x/y/w/h/elements，element 带
  id/label/kind/x/y/w/h 与可选的 link（目标画板的 id）。
- 公开发行版只带一份通用示例数据（seed/designpanel-seed.json），
  真实项目靠**导入**：面板页的「导入数据」按钮，或
  POST /plugins/designpanel/api/import（请求体为完整项目 JSON）。
  导入会**整项目替换**当前数据并落盘。
- 导入校验：frames 必须是数组、每张画板与元素字段必须齐全，否则整单
  拒绝并返回明确的 400 错误信息（指出第几张画板缺什么字段）；
  element.link 指向不存在的画板时不拒绝整单——该链接被忽略，
  并在响应的 warnings 里逐条列出。导入失败时把错误原文转述给用户，
  不要含糊说「导入失败」。
- 导出：GET /plugins/designpanel/api/export 返回当前项目完整 JSON，
  或面板页的「导出数据」按钮下载。用它做备份或在两台机器间搬运。
`;

export const SKILL = {
  name: SKILL_NAME,
  description: '设计面板（designpanel）的编号规矩与工具用法：画板编号 s<层>-<序号> 的含义、引用画板时用编号＋标题、三个 designpanel_* 工具的分工，以及项目 JSON 的导入/导出规则。',
  whenToUse: 'When the user asks about the design panel project （设计面板/画板）, looks up a frame by code or title, asks where a frame links to or from, or wants to import/export the panel project data.',
  source: 'custom',
  content: SKILL_CONTENT,
};
