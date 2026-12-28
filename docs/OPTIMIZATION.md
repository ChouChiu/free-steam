# 保行为优化记录

## 已完成的改动

| 分组         | 修改                                                                                  | 风险                                   | 验证                                                                                |
| ------------ | ------------------------------------------------------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------- |
| 模块边界     | feature→app/其他feature禁边；alias与相对路径一致；renderer传递Node依赖检查            | 误识别路径或合法类型导入               | 正反架构fixture、完整typecheck、生产构建                                            |
| 渲染公开入口 | 同功能queries/state/navigation从barrel抽出，叶组件直接引用；主题token移到shared       | ESM循环、store实例重复、bundle顺序     | 架构测试、主题单元测试、六页面真实Electron导航                                      |
| 任务服务     | IPC仅校验及绑定；纯service负责队列/进度；安装记录独立                                 | 队列次序、80ms节流、失败语义漂移       | 四并发、79/80/81ms假时钟、终态、原源/Auto重试、持久化失败只告警测试                 |
| 本地包       | 解析、预览、导出与批量处理脱离Electron IPC                                            | 文件AppID、输出字节及部分失败改变      | ZIP/Lua/manifest fixture、双缓存查找顺序、文件计数及批量顺序                        |
| 网络与缓存   | response清理独立；session初始化/退出收尾；仅清过期LRU/origin                          | 连接中断、认证监听器泄露、缓存再加载   | mocksession流式body、只取消输家、pending session退出、LRU重排过期测试               |
| 窗口回收     | 真实隐藏/最小化90秒后单次回收；不清热HTTP/renderer缓存；不在事件中同步WAL收缩         | 后台占用或恢复体验变化                 | 单元测试与原版/当前冷暖启动；长期隐藏与驱动场景见复现矩阵                           |
| 设置及输入   | 真query data首次初始化；portal Save关联form；Affix样式；交互右区和清焦点              | 覆盖dirty草稿、误提交或焦点丢失        | 真实Electron鼠标Save、仅一个字段变化、form owner、Browse、Clear                     |
| UI生命周期   | 向导request id/退出快照、SourceEditor会话、Drawer保留、热键层级、双语ARIA、Tabs panel | 快速重开/多overlay竞态、键盘与布局变化 | 向导状态单元测试、真实打开/关闭/快速重开、Escape保留后台详情、亮暗截图              |
| 列表与动效   | 虚拟key按实体、估算变化measure刷新；独立行按钮/子操作；局部reduced motion             | 测量漂移、点击层级、焦点移出视窗       | 240条真实Lua扫描、DOM行数有界/唯一/滚动、静态层级复核；更细交互列待验证             |
| 发布链       | Builder staging不上传；AppImage原字节；deb保真重压；metadata和sidecar最终校正         | 破坏签名/安装载荷或更新文件            | Linux真实package、tar完整摘要、SHA512/size/URL、blockmap结构；Windows/macOS fixture |
| 基准工具     | 独立profile、外部spawn计时、缺测null、失败保留stderr、优雅进程收尾                    | 假零/不等价运行或清理误判              | 12工具单元测试、统一脚本交错cold/warm样本、PID/starttime身份校验                    |

## 冗余删除依据

| 删除项                                | 调用证据与保留价值判断                                                                       | 替代验证                                                                     |
| ------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| SourcesRepo.seedSourcesIfEmpty        | 生产首启已走syncBuiltinDefaults；仅SQLite测试使用旧helper                                    | fixture改用版本化生产初始化入口，保留首启及已有数据用例                      |
| getDefaultSources与无消费者barrel出口 | 仅默认源测试消费无since的薄映射；真实初始化使用getDefaultSourceSeeds                         | 原断言迁到真实seed，不移除默认源或版本元数据                                 |
| 三个分类薄包装及冗余re-export         | isDepotHydrator/isDepotKeysDbSource/isBundleArchiveSource无实际生产消费者，adapter解析已统一 | 分类断言改为resolveSourceAdapter/isHydratorSource；保留isCdnSource真实UI调用 |
| 跨模块无消费者re-export               | 仅撤出public barrel或中间转发；内部pingSource等仍被IPC调用的实现保留                         | 导入查询、typecheck、架构及相关测试                                          |
| bench旧数据库实现分支                 | 原路径已不存在，当前项目固定SqliteConnection与SourcesRepo                                    | 基准直接使用当前repo，缺文件/错误接口报错，不静默换实现                      |
| afterAllArtifactBuild原位重压         | 唯一配置调用已改为staging最终化；旧AppImage重拼丢blockmap且metadata失配                      | 保留deb重压能力，增加载荷保真/最终metadata测试和真实Linux包验证              |

没有按测试数量删除测试。新增回归针对实际分支：显式primary的archive donor、DLC选择范围、共享depot排除、CDN401/403/404切provider、任务状态和流式响应。

保留GitHub镜像/代理、Steam地区与SteamCMD、CDN provider/host、Lua-only archive补全、密钥池缓存、Flatpak/Windows、Linux ViewTransition绕行、窗口显示兜底、版本化迁移和SQL批处理。

## 验证结果

- 原始提交单元测试：116通过、0失败；原始生产构建通过。
- 当前完整单元测试：161通过、0失败；lint、双进程typecheck、生产构建通过。
- Mantine静态检查：0错误、0警告；仍以实际Electron与截图验证补足namespace漏检。
- 同一隔离Electron回归：原版21通过/6失败，当前27通过/0失败。
- 拆分验证工具后新增三项高风险交互：当前30通过/0失败；同列数网格resize行距更新、封面真实点击选中、快捷导出不改变选择、键盘跨虚拟窗口焦点与自动滚动通过。
- 四项已确认的实际改善：portal表单归属、鼠标单字段保存并持久化、搜索清空后焦点、Modal Escape不关闭后台详情。
- 原版两个快速重开失败是无label关闭按钮导致脚本selector失配，不当作旧版本必然竞态；Browse及退出body采样原版也通过。
- 真实GPU诊断：gpu_compositing、rasterization、video_decode均enabled；这不是本地视频播放的硬解证明。
- 新Linux deb/原Builder deb的data.tar和control.tar摘要一致，最终metadata与成品SHA512/size吻合；AppImage保留原字节与93992字节内嵌blockmap。

## 性能对照

十轮 ABBA，每个版本各 20 次新 profile 启动及 20 次暖重启，全部 80 次有效且退出确认；同一 Electron 45.8.2、KDE Wayland、i7-12700H、离线域名解析条件，显示后采样 3200ms。原始样本与环境摘要写入 `.tmp/optimization/comparison.json`。

| 指标                          | 原版            | 当前            | 判断                                    |
| ----------------------------- | --------------- | --------------- | --------------------------------------- |
| 冷启动 p50 / p95（ms）        | 437.21 / 507.99 | 433.85 / 492.57 | 变化在波动内，未证明稳定提速            |
| 暖启动 p50 / p95（ms）        | 425.12 / 482.04 | 438.34 / 527.27 | p95增加45.23ms，需继续观察，不宣称改善  |
| 冷启动后全进程 PSS p50（MiB） | 388.19          | 387.96          | 基本持平                                |
| 暖启动后全进程 PSS p50（MiB） | 337.33          | 337.87          | 基本持平                                |
| 显示后稳态 CPU 中位（单核%）  | 0               | 0               | 采样粒度内未见CPU活动，不代表绝对零开销 |
| main产物（B）                 | 186,798         | 187,812         | +1,014，生命周期修复与可维护性成本      |
| renderer产物（B）             | 1,136,366       | 1,142,264       | +5,898（0.52%），UI修复成本             |
| preload产物（B）              | 2,448           | 2,448           | 不变                                    |

原版/当前的按运行序号配对启动均值差：冷 +6.02ms（近似95%区间 −18.35～30.39ms），暖 +11.99ms（−7.00～30.98ms）。样本不足以证明均值改变；暖启动尾部仍单列为待观察，不用区间掩盖 p95 上升。纯解析器/筛选/SQLite生产逻辑未改，单独顺序微基准存在环境波动，不把微基准差异归功于此次重构。

GPU合成/栅格/解码能力保持enabled；没有可归因的GPU利用率/显存降低数据。回收修复的主要收益是保留在途连接与暖缓存，长期资源下降仍需专用场景矩阵验证。

已验证的同次构建安装包压缩：Builder deb 89,253,872 B → finalized deb 77,398,484 B，减少 11,855,388 B（13.28%）；AppImage 88,629,012 B保持原字节，避免以丢失blockmap换体积。

## 尚待专用环境或更细交互验证

- Windows/macOS真实签名、安装和升级器/外部blockmap链路；本轮仅fixture通过。
- 真实90/120/300秒后台、慢网/代理安装、物理窗口DPI及各显卡稳定性。
  - 额外长期本地响应探针已运行并退出，但慢等待发生在测量前，隐藏后读到空尾数据；该探针结论为 inconclusive，不当作在途连接保真证据。网络保真目前由流式mock回归覆盖。
- 本地codec视频的实际decoder、GPU video engine与掉帧。
- 物理窗口最小尺寸、真实操作系统目录选择器与各平台输入法；CDP尺寸和目录选择fixture仅覆盖渲染与IPC链路。
- 不宣称所有UI状态或平台均动态验证；补充步骤见 [PERFORMANCE.md](./PERFORMANCE.md)。

## 保行为决策

未改业务规则、IPC/数据库结构、主要依赖版本、窗口最小尺寸或正常动效时长。Library及六页面加载策略保持当前行为；全路由lazy、强制低heap/GC与worker迁移未获得超出测量噪声的必要性证据，不强行合入。硬件加速/硬解相关flags不关闭，libffmpeg及有效运行资源保留。
