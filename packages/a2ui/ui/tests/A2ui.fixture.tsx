import { Text, View, mount, signal } from "nsh";
import activate from "../Entry";

function Fixture() {
  const sentMessages = signal<string[]>([]);
  const backendCalls = signal<string[]>([]);
  let renderer = null as ((props: any) => any) | null;

  activate({
    host: "desktop",
    locale: () => "zh-CN",
    currentSession: () => ({ id: "s1", running: false }),
    registerToolRenderer(contribution) {
      renderer = contribution.render;
      return () => {};
    },
    async invokeBackend(pluginId: string, method: string, params?: unknown) {
      backendCalls.update((prev) => [...prev, `${pluginId}:${method}`]);
      const p = (params ?? {}) as {
        action: string;
        code: string;
        data: Record<string, unknown>;
      };
      if (method === "runAction" && p.action === "next_step") {
        const nextStep = Number(p.data.step ?? 0) + 1;
        return {
          data: {
            ...p.data,
            step: nextStep,
            status: `步骤 ${nextStep}`,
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
  });

  const payload = JSON.stringify({
    kind: "pig.a2ui.v1",
    title: "本地交互演示",
    surfaceId: "demo",
    handlers: {
      next_step: "data.step = (data.step || 0) + 1; data.status = '步骤 ' + data.step; return data;",
    },
    messages: [
      {
        version: "1.0",
        createSurface: {
          surfaceId: "demo",
          catalogId: "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json",
          dataModel: { env: "staging", count: 1, step: 0, status: "步骤 0" },
          components: [
            {
              id: "root",
              component: "Column",
              children: ["status_txt", "count_txt", "row_btns"],
            },
            { id: "status_txt", component: "Text", text: { "@path": "/status" }, variant: "body" },
            {
              id: "count_txt",
              component: "Text",
              text: { "@call": "formatString", args: { value: "计数: ${/count}" } },
              variant: "body",
            },
            {
              id: "row_btns",
              component: "Row",
              children: ["next_btn", "inc_btn", "reset_btn", "confirm_btn"],
            },
            {
              id: "next_btn",
              component: "Button",
              child: "next_lbl",
              action: { event: { name: "next_step" } },
            },
            { id: "next_lbl", component: "Text", text: "下一步" },
            {
              id: "inc_btn",
              component: "Button",
              child: "inc_lbl",
              action: {
                functionCall: {
                  "@call": "increment",
                  args: { path: "/count", by: 1 },
                },
              },
            },
            { id: "inc_lbl", component: "Text", text: "加一" },
            {
              id: "reset_btn",
              component: "Button",
              child: "reset_lbl",
              action: {
                functionCall: {
                  "@call": "resetData",
                  args: {},
                },
              },
            },
            { id: "reset_lbl", component: "Text", text: "重置" },
            {
              id: "confirm_btn",
              component: "Button",
              child: "confirm_lbl",
              variant: "primary",
              action: {
                event: {
                  name: "deploy_confirm",
                  context: { env: { "@path": "/env" }, step: { "@path": "/step" } },
                },
              },
            },
            { id: "confirm_lbl", component: "Text", text: "确认部署" },
          ],
        },
      },
    ],
  });

  const skippedOther = renderer?.({
    api: {},
    extensionId: "com.pigcode.ext.a2ui",
    item: () => ({
      id: "t-other",
      tool: "CallTool",
      summary: "OtherTool · {}",
      detail: "{\"name\":\"OtherTool\",\"arguments\":{}}",
      output: "{\"ok\":true}",
      status: "done",
      approvalPending: false,
    }),
  });

  return (
    <View class="flex-1 bg-background p-4">
      {renderer?.({
        api: {},
        extensionId: "com.pigcode.ext.a2ui",
        item: () => ({
          id: "t1",
          tool: "CallTool",
          summary: "RenderUi · {\"title\":\"本地交互演示\"}",
          detail: "{\"name\":\"RenderUi\",\"arguments\":{\"title\":\"本地交互演示\"}}",
          output: payload,
          status: "done",
          approvalPending: false,
        }),
      })}
      <Text testID="other-skipped">{skippedOther === null ? "other-skipped-ok" : "other-not-skipped"}</Text>
      <Text testID="backend-calls">{backendCalls().join(",")}</Text>
      <Text testID="sent-count">{`sent:${sentMessages().length}`}</Text>
      <Text testID="sent-payload">{sentMessages().join("\n")}</Text>
    </View>
  );
}

mount(() => <Fixture />);
