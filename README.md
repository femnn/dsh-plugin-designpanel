# dsh-plugin-designpanel 🖼️

「设计面板」for [DeepSeek Harness (dsh)](https://github.com/deepseek-ai/deepseek-harness)：
把一个 App 的界面设计稿装进 dsh —— 一组手机画板按跳转层级排在画布上，
每张画板带 `s<层>-<序号>` 编号徽标，画板里的元素可以点按跳转到另一张画板；
智能体能按编号查画板、看跳转关系，人能在 Web UI 里打开面板页在画布上
漫游、点着元素一路跳过去。

![dsh](https://img.shields.io/badge/dsh-0.2.2--rc.1-blue) ![license](https://img.shields.io/badge/license-MIT-green)

## 功能

- **画板模型**：一个项目（project）＝一组画板（frame）。画板带编号
  `code`（格式 `s<层>-<序号>`，如 `s1-01`）、标题、层级 `layer`
  与画布坐标；画板内的元素（element）带标签、类型与坐标，可选
  `link` 指向另一张画板的 id，表示「点这个元素跳到那张画板」。
- **层级**：层＝从入口出发的跳转深度。第 1 层是入口层（启动页、首页、
  一级页签页），点一次跳到的画板是第 2 层，依次类推。
- **智能体工具**（`ctx.tools`）：
  | 工具 | 作用 |
  |---|---|
  | `designpanel_overview` | 项目全貌：层级划分、每层画板数、全部编号清单 |
  | `designpanel_search` | 按编号精确查（大小写不敏感）或按标题关键词模糊查 |
  | `designpanel_board` | 单张画板详情：元素清单、出边跳转、哪些画板跳进来 |
- **面板页与 API**：Host 路由托管 JSON API（`/api/state`、
  `/api/import`、`/api/export`）供 Web UI 内的整页面板调用；另有单文件
  HTML 直达页 `GET /plugins/designpanel`（降级/直达用）。页面是可漫游的
  画布：拖拽平移、滚轮缩放、按层显示层带标题，画板渲染为带
  `#E60023` 红色编号徽标的手机卡片；点带链接的元素会跳转并居中目标
  画板（带闪烁环），底部提示条显示「元素 → 编号 · 标题」并在 3 秒后
  自动消失；「返回」按钮按跳转来源逐级回退；搜索框按编号/标题过滤画板。
- **Client 入口**：Web UI 左侧边栏面板行「设计面板」，点开在中间栏
  整页打开面板（与会话同为 `main` keyed 槽位的两个 key，见下方
  「实现说明」）；页面功能与直达页一致。
- **使用口径 skill**（`designpanel-guide`）：把编号规矩写给智能体——
  引用画板一律用「编号＋标题」，以及三个工具的分工与导入/导出规则。

## 安装

```bash
# 从 GitHub 安装（推荐）
dsh plugin --profile web add github:femnn/dsh-plugin-designpanel

# 或本地目录调试
dsh plugin --profile web add /path/to/dsh-plugin-designpanel
# link: 方式本地调试需先在插件目录跑一次 npm install 装齐依赖
```

然后正常启动 `dsh web` 即可。可以直接对智能体说：

- 「设计面板里都有什么页面？」
- 「s2-02 是哪张画板，从哪能跳进去？」
- 「从首页点得下去的地方都通向哪？」

面板入口：Web UI 左侧边栏点「设计面板」；直达页地址：
`http://<dsh web 地址>/plugins/designpanel`。

可选配置（profile 的 cordis.patch.yml 里给 `designpanel` 行加 config）：

```yaml
- id: designpanel
  name: 'dsh-plugin-designpanel'
  config:
    dataDir: '/some/dir'   # 数据文件目录，默认 $DSH_HOME/plugins/designpanel
```

## 导入自己的设计数据

**公开发行版只带一份通用示例数据**（「示例应用 · Demo」，12 张中性
占位画板），不含任何真实产品设计。把你自己的设计项目导进来有两种方式：

- **面板页**：点工具栏「导入数据」，选一个 `.json` 文件或把 JSON
  粘贴进去，导入成功后画布自动刷新；「导出数据」按钮下载当前项目 JSON。
- **API**：

```bash
# 导入（整项目替换当前数据）
curl -X POST http://<dsh web 地址>/plugins/designpanel/api/import \
  -H 'content-type: application/json' \
  --data @my-project.json

# 导出（备份 / 往返）
curl http://<dsh web 地址>/plugins/designpanel/api/export > backup.json

# 当前完整项目 + 概览
curl http://<dsh web 地址>/plugins/designpanel/api/state
```

JSON 格式（最小示例，两张画板、一条跳转）：

```json
{
  "name": "我的项目",
  "frames": [
    {
      "id": "home", "code": "s1-01", "title": "首页", "layer": 1,
      "x": 0, "y": 0, "w": 360, "h": 720,
      "elements": [
        { "id": "home-e1", "label": "推荐卡片", "kind": "card",
          "x": 16, "y": 200, "w": 328, "h": 120, "link": "detail" }
      ]
    },
    {
      "id": "detail", "code": "s2-01", "title": "详情页", "layer": 2,
      "x": 440, "y": 0, "w": 360, "h": 720,
      "elements": [
        { "id": "detail-e1", "label": "标题文本", "kind": "text",
          "x": 16, "y": 80, "w": 328, "h": 32 }
      ]
    }
  ]
}
```

字段说明：

- 项目：`name`（项目名）、`frames`（画板数组）；`id` 可省略，自动生成。
- 画板：`id`（项目内唯一，link 按它寻址）、`code`（编号，建议
  `s<层>-<序号>`）、`title`、`layer`（层级数字）、`x/y/w/h`
  （画布坐标与尺寸，元素坐标相对画板左上角）。
- 元素：`id`、`label`（显示文字）、`kind`（类型，如
  button/card/list-item/input/text/image/header/tabbar/media）、
  `x/y/w/h`，可选 `link`（目标画板的 `id`）。

导入校验（不悄悄失败）：

- 结构不对（`frames` 不是数组、某张画板或元素缺字段、坐标不是数字、
  画板 id 重复）→ 整单拒绝，返回 `400` 与明确错误信息
  （如 `frames[0] 缺少 code（画板编号，如 s1-01）`），当前数据不变。
- `link` 指向不存在的画板 → **不拒绝整单**：导入成功，该链接被忽略，
  并在响应的 `warnings` 里逐条列出。
- 成功响应：`{ "ok": true, "frames": 画板数量, "warnings": [...] }`。

## 数据说明

- 运行时数据存在 `$DSH_HOME/plugins/designpanel/data.json`（单文件
  JSON，每次变更原子写回）。三个工具与 `/api/state` 读的都是这份
  当前数据，不是静态种子；删掉该文件即可回到种子示例状态。
- 种子数据 `seed/designpanel-seed.json` 是通用示例项目（中性占位
  界面：启动页、首页、列表页、详情页、播放页、搜索、消息、个人中心、
  设置、登录等），随包分发仅作冷启动与功能演示。

## 实现说明（对齐 dsh 0.2.2 线的实际 API）

- Host 插件 `lib/index.js`：`ctx.provide('designpanel', store)` 提供
  数据服务，`ctx.tools.register(defineTool(...))` 注册 3 个工具，
  `ctx.skills.register(...)` 注册使用口径 skill。
- 数据层 `lib/store.js`：种子初始化、查询（overview/search/board）、
  导入校验与落盘共用一个 `validateProject`——面板页导入与 API 导入
  走的是同一条校验路径，悬空 link 在校验第二遍统一摘除并汇总
  warnings。
- Web 子插件 `lib/web.js`（patch 里的第二行
  `dsh-plugin-designpanel/web`）：依赖 `webServer` 与 `designpanel`
  服务，用一条 prefix 路由托管面板页与 API（resource 路由只答
  GET/HEAD，故用 handler 形态以便 POST 导入）。
- **页面级 UI（Client 半）**：`main` 是 keyed 槽位，按侧边栏选中的
  面板 id 派发——没选面板时宿主回落到 key `conversation`（会话），
  插件页与会话是同一个槽的两个 key，不存在「会话独占」。Client 半
  （`lib/client.js`，`__ModuleLoader__` 产物格式）按标准做法注册两处：
  `sidebar.panellist`（list，`id: 'designpanel'`、`order: 40`、字典
  label ＋手写 SVG 图标）与 `main`（keyed，`key: 'designpanel'`），
  两处都声明 `locale: 'designpanel'`，字典经 `ctx.locale.register`
  注册（zh/en）。页面组件只依赖 `react` 基线、手写组件与样式，
  不 require 任何 @deepseek-ai 内部 client 包；数据走上方 Host 路由
  的 `/api/*`。Host 的 HTML 页保留为直达/降级页。
  机制依据：实测教程《从零写一个 DSH 插件：在左侧菜单栏加一个「测试」》
  https://jishuzhan.net/article/2117461349811617794
- 安全提示：面板路由是同源明文 HTTP 路由，**不经过 Web UI 的一次性
  token 门禁**（0.2.2-rc.1 实测）；dsh web 默认只绑回环地址，
  请勿把该端口直接暴露到公网——尤其 `/api/import` 能整项目替换数据。

## 验证

本机已跑：`node --check` 覆盖全部 `lib/*.js` 与直达页内嵌脚本；
`scripts/smoke-test.mjs` 无头冒烟 33 项断言全过——stub ctx 下
apply 注册服务/skill/3 个工具、工具对种子数据的查询、经 web 路由
同一条导入路径导入两画板小项目（悬空 link → 成功＋warning、
overview 随即反映新项目）、损坏 payload 被 400 拒绝且数据不变、
`/api/export` 往返、client 半模块外壳与槽位注册。尚未验证：真实 dsh
宿主内的 bundle 安装与浏览器内像素级渲染（需人工打开 Web UI 看一眼）
与工具的端到端模型调用（需要模型 API Key）。

```bash
node scripts/smoke-test.mjs
```

## 目录

```
lib/index.js    Host 插件：数据服务 + 工具注册 + skill
lib/store.js    JSON 数据层（种子初始化、查询、导入校验与落盘）
lib/tools.js    3 个 designpanel_* 工具定义
lib/skill.js    designpanel-guide skill（编号规矩与工具用法）
lib/web.js      Web 子插件：面板页与 state/import/export API 路由
lib/panel.html  直达/降级面板页（单文件，画布查看器＋导入/导出）
lib/client.js   Client 半：侧边栏面板行 + main 整页面板（预构建格式）
scripts/smoke-test.mjs  无头冒烟测试（stub 宿主/ctx/路由/client 外壳）
seed/designpanel-seed.json  通用示例项目种子（无真实设计数据）
skills/designpanel/SKILL.md 同一 skill 的文件版
cordis.patch.yml        bundle 补丁（两行插件）
```

## License

MIT
