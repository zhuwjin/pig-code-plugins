import { Scroll, Text, View, mount, signal } from "nsh";
import activate from "../Entry";

function ExtendedFixture() {
  const sentMessages = signal<string[]>([]);
  const openedTab = signal<string>("");
  let renderer = null as ((props: any) => any) | null;
  let stageTabRenderer = null as ((ctx: any) => any) | null;
  let capturedApi = null as any;

  const mockApi = {
    host: "desktop" as const,
    locale: () => "zh-CN",
    currentSession: () => ({ id: "s1", running: false }),
    registerToolRenderer(contribution: any) {
      renderer = contribution.render;
      return () => {};
    },
    registerRightPanelTab(tab: any) {
      stageTabRenderer = tab.render;
      return () => {};
    },
    openRightPanelTab(tabId: string) {
      openedTab.set(tabId);
    },
    async invokeBackend(_pluginId: string, method: string, params?: unknown) {
      const p = (params ?? {}) as {
        action: string;
        data: Record<string, unknown>;
        context?: Record<string, unknown>;
      };
      if (method === "runAction" && p.action === "tick") {
        const step = Number(p.data.step ?? 0) + 1;
        const done = step >= 2;
        return {
          data: {
            ...p.data,
            step,
            progress: step * 50,
            status: done ? "播放完成" : `帧 ${step}`,
            done,
            bars: [
              { label: "A", value: step * 3, color: done ? "sorted" : "compare" },
              { label: "B", value: 9 - step * 2, color: "default" },
            ],
            shapes: [
              { type: "rect", x: 10 + step * 20, y: 20, width: 60, height: 30, radius: 6, fill: "primary" },
              { type: "circle", x: 140, y: 50, r: 16, fill: "chart-2" },
              { type: "text", x: 140, y: 50, text: String(step), fill: "background", align: "center" },
            ],
          },
          ...(done ? { stopAutoPlay: true } : {}),
        } as any;
      }
      if (method === "runAction" && p.action === "pick_row") {
        const row = (p.context?.row ?? {}) as Record<string, unknown>;
        return {
          data: {
            ...p.data,
            selectedSummary: `选中行: ${String(row.name ?? "")}`,
          },
        } as any;
      }
      if (method === "runAction" && p.action === "pick_tree") {
        return {
          data: {
            ...p.data,
            selectedSummary: `选中节点: ${String(p.context?.label ?? "")}`,
          },
        } as any;
      }
      return { data: p.data } as any;
    },
    setDraft() {},
    sendMessage(text: string) {
      sentMessages.update((prev) => [...prev, text]);
      return true;
    },
    showNotice() {},
  };
  capturedApi = mockApi;
  activate(mockApi);

  const payload = JSON.stringify({
    kind: "pig.a2ui.v1",
    title: "扩展组件总览",
    surfaceId: "ext",
    handlers: {
      tick: "return data;",
      pick_row: "return data;",
      pick_tree: "return data;",
    },
    messages: [
      {
        version: "1.0",
        createSurface: {
          surfaceId: "ext",
          catalogId: "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json",
          dataModel: {
            step: 0,
            progress: 0,
            playing: false,
            done: false,
            status: "帧 0",
            selectedSummary: "未选择",
            bars: [
              { label: "A", value: 4, color: "compare" },
              { label: "B", value: 8, color: "sorted" },
            ],
            shapes: [
              { type: "rect", x: 10, y: 20, width: 60, height: 30, radius: 6, fill: "primary" },
              { type: "line", x1: 70, y1: 35, x2: 120, y2: 50, stroke: "muted", lineWidth: 2 },
              { type: "circle", x: 140, y: 50, r: 16, fill: "chart-2" },
              { type: "path", d: "M 200 20 L 230 60 L 170 60 Z", fill: "chart-4" },
              { type: "text", x: 140, y: 50, text: "0", fill: "background", align: "center" },
            ],
            rows: [
              { name: "Rust", score: 98 },
              { name: "TypeScript", score: 92 },
            ],
            code: "fn main() {\n    println!(\"hello\");\n}",
            oldCode: "const mode = 'dev';\n",
            newCode: "const mode = 'prod';\n",
            tree: [
              {
                id: "src",
                label: "src",
                badge: "dir",
                children: [
                  { id: "main", label: "main.rs", badge: "1.2KB" },
                ],
              },
            ],
            graphNodes: [
              { id: "desktop", caption: "Desktop UI", category: "Client", group: "Apps" },
              { id: "mobile", caption: "Mobile UI", category: "Client", group: "Apps" },
              { id: "daemon", caption: "pig-daemon", category: "Core", group: "Backend" },
              { id: "plugin", caption: "A2UI Plugin", category: "Plugin", group: "Backend" },
            ],
            graphEdges: [
              { from: "desktop", to: "daemon", caption: "WS" },
              { from: "mobile", to: "daemon", caption: "Relay" },
              { from: "daemon", to: "plugin", caption: "QuickJS" },
            ],
            flowNodes: [
              { id: "web", label: "Web 控制台", subtitle: "React / SPA", group: "客户端层" },
              { id: "app", label: "桌面客户端", subtitle: "NSH Native", group: "客户端层" },
              { id: "gw", label: "API 网关", badge: "HTTPS", group: "接入层" },
              { id: "svc", label: "核心服务", subtitle: "Rust Daemon", group: "服务层" },
            ],
            flowEdges: [
              { source: "web", target: "gw", label: "HTTPS" },
              { source: "app", target: "gw", label: "WS" },
              { source: "gw", target: "svc", label: "RPC", animated: true },
            ],
          },
          components: [
            {
              id: "root",
              component: "Column",
              children: [
                "status_badge",
                "kpi_row",
                "caption_md",
                "callout_badge",
                "prog",
                "play_btn",
                "bar_plot",
                "draw_canvas",
                "arch_flow",
                "arch_graph",
                "tbl",
                "sel_txt",
                "code_view",
                "diff_view",
                "file_tree",
              ],
            },
            { id: "status_badge", component: "Badge", text: { "@path": "/status" }, tone: "info" },
            {
              id: "kpi_row",
              component: "Row",
              children: ["kpi_1", "kpi_2", "kpi_3", "kpi_4"],
            },
            { id: "kpi_1", component: "Badge", text: "报工 1,299,693 条", description: "日均 43,323 条", tone: "neutral" },
            { id: "kpi_2", component: "Badge", text: "报工数量 2,709,855", description: "日均 90,329 件", tone: "neutral" },
            { id: "kpi_3", component: "Badge", text: "峰值 11-26", description: "58,938 条", tone: "neutral" },
            { id: "kpi_4", component: "Badge", text: "异常低产 2 天", description: "11-07 仅 12 条", tone: "danger" },
            { id: "caption_md", component: "Text", variant: "caption", text: "**每日报工条数**" },
            {
              id: "callout_badge",
              component: "Badge",
              text: "提示",
              description: "所有扩展组件均使用原生渲染",
              tone: "success",
            },
            { id: "prog", component: "Progress", label: "演示进度", value: { "@path": "/progress" }, tone: "success" },
            {
              id: "play_btn",
              component: "Button",
              child: "play_lbl",
              variant: "primary",
              action: {
                functionCall: {
                  "@call": "toggleAutoPlay",
                  args: { action: "tick", intervalMs: 120, runningPath: "/playing" },
                },
              },
            },
            { id: "play_lbl", component: "Text", text: "自动播放" },
            {
              id: "bar_plot",
              component: "Plot",
              kind: "bar",
              title: "原生柱状图",
              data: { "@path": "/bars" },
              yDomain: [0, 10],
              height: 150,
              showLabels: true,
            },
            {
              id: "draw_canvas",
              component: "Canvas",
              width: 300,
              height: 100,
              showGrid: true,
              caption: "原生画布演示",
              shapes: { "@path": "/shapes" },
            },
            {
              id: "arch_flow",
              component: "Flow",
              title: "分层流程图",
              direction: "TB",
              height: 280,
              nodes: { "@path": "/flowNodes" },
              edges: { "@path": "/flowEdges" },
            },
            {
              id: "arch_graph",
              component: "Graph",
              title: "架构关系图",
              layout: "hierarchical",
              direction: "LR",
              height: 220,
              nodes: { "@path": "/graphNodes" },
              edges: { "@path": "/graphEdges" },
            },
            {
              id: "tbl",
              component: "DataTable",
              caption: "语言评分",
              columns: [
                { key: "name", label: "语言" },
                { key: "score", label: "评分", align: "right" },
              ],
              rows: { "@path": "/rows" },
              rowAction: { name: "pick_row" },
            },
            { id: "sel_txt", component: "Text", text: { "@path": "/selectedSummary" } },
            {
              id: "code_view",
              component: "Code",
              filename: "main.rs",
              language: "rust",
              code: { "@path": "/code" },
            },
            {
              id: "diff_view",
              component: "DiffView",
              filename: "config.ts",
              language: "typescript",
              oldValue: { "@path": "/oldCode" },
              newValue: { "@path": "/newCode" },
            },
            {
              id: "file_tree",
              component: "Tree",
              items: { "@path": "/tree" },
              expandAll: true,
              height: 120,
              selectAction: { name: "pick_tree" },
            },
          ],
        },
      },
    ],
  });

  const streamingDone = signal(false);
  const streamingEl = renderer?.({
    api: {},
    extensionId: "com.pigcode.ext.a2ui",
    item: () => ({
      id: "stream1",
      tool: "CallTool",
      summary: "RenderUi",
      detail: "{\"name\":\"RenderUi\",\"args\":{\"title\":\"流式关系图\"}}",
      output: streamingDone() ? payload : "",
      status: streamingDone() ? "done" : "running",
      approvalPending: false,
    }),
  });

  return (
    <Scroll class="flex-1 bg-background p-4">
      <View class="gap-3">
        {renderer?.({
          api: {},
          extensionId: "com.pigcode.ext.a2ui",
          item: () => ({
            id: "ext1",
            tool: "RenderUi",
            summary: "RenderUi",
            detail: "{}",
            output: payload,
            status: "done",
            approvalPending: false,
          }),
        })}
        <View
          role="button"
          testID="finish-stream-btn"
          onPress={() => streamingDone.set(true)}
          class="self-start rounded border border-border px-2 py-1"
        >
          <Text class="text-xs text-foreground">完成流式渲染</Text>
        </View>
        {streamingEl}
        <If when={openedTab() === "a2ui-stage"}>
          <View testID="fixture-right-panel" class="h-[720px] w-full border border-border">
            {stageTabRenderer?.({ api: capturedApi, extensionId: "com.pigcode.ext.a2ui" })}
          </View>
        </If>
        <Text testID="ext-opened-tab">{`tab:${openedTab()}`}</Text>
        <Text testID="ext-sent">{`sent:${sentMessages().length}`}</Text>
      </View>
    </Scroll>
  );
}

mount(() => <ExtendedFixture />);
