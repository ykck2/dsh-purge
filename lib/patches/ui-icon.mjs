// [dsh-purge] 访问模式选单：给 full-ask（自主模式）原生图标。
// 复用宿主内置但隐藏预设（auto）专用的 PermissionIconAutoReview*——
// 语义同为"自动化执行"，视觉与官方图标完全一致。
// 三种宿主构建：rc.5 格式化（桌面解包布局）、rc.3 压缩单行（npm 全局）、
// 0.3.0 压缩单行且每条是 {menu: Regular, trigger: Medium} 双图标对象。
export const UI_ICON_PATCHES = [
  {
    id: 97,
    name: "ACCESS_MODE_GLYPH_FULL_ASK",
    layer: "界面",
    layer_en: "UI",
    desc: "自主模式（full-ask）在访问模式选单显示原生图标 / native glyph for the full-ask preset",
    file: "client-ui-presets-glyph",
    optional: true,
    replacements: [
      {
        // 0.3.0（npm 宿主/桌面 0.3.x）压缩单行构建：每条 {menu, trigger} 双图标
        pattern: "]]);function permissionGlyph",
        replace:
          '],[`full-ask`,{menu:(0,react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.PermissionIconAutoReviewRegular,{}),trigger:(0,react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.PermissionIconAutoReviewMedium,{})}]]);function permissionGlyph/* [dsh-purge] full-ask glyph 030 */',
      },
      {
        // rc.5（桌面解包布局）格式化构建
        pattern:
          "\t\t\t[AUTO_REVIEW_PRESET, (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.PermissionIconAutoReviewRegular, {})]\n\t\t]);",
        replace:
          '\t\t\t[AUTO_REVIEW_PRESET, (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.PermissionIconAutoReviewRegular, {})],\n\t\t\t["full-ask", (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.PermissionIconAutoReviewRegular, {})] // [dsh-purge] full-ask glyph\n\t\t]);',
      },
      {
        // rc.3（npm 全局宿主）压缩单行构建
        pattern:
          "[AUTO_REVIEW_PRESET,(0,react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.PermissionIconAutoReviewRegular,{})]",
        replace:
          '[AUTO_REVIEW_PRESET,(0,react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.PermissionIconAutoReviewRegular,{})],[`full-ask`,(0,react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.PermissionIconAutoReviewRegular,{})]/* [dsh-purge] full-ask glyph */',
      },
    ],
    markersAny: true,
    markers: [
      "/* [dsh-purge] full-ask glyph 030 */",
      '["full-ask", (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.PermissionIconAutoReviewRegular, {})] // [dsh-purge] full-ask glyph',
      "/* [dsh-purge] full-ask glyph */",
    ],
  },
];
