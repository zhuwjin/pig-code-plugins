import { Text, View, mount, signal } from "nsh";
import activate from "../Entry";

function Fixture() {
  const sentMessages = signal<string[]>([]);
  let renderer: ((props: any) => any) | null = null;

  activate({
    host: "desktop",
    locale: () => "zh-CN",
    currentSession: () => ({ id: "s1", running: false }),
    registerToolRenderer(contribution) {
      renderer = contribution.render;
      return () => {};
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
    title: "部署确认",
    surfaceId: "deploy",
    messages: [
      {
        version: "1.0",
        createSurface: {
          surfaceId: "deploy",
          catalogId: "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json",
          dataModel: { env: "staging" },
          components: [
            { id: "root", component: "Column", children: ["heading", "confirm_btn"] },
            { id: "heading", component: "Text", text: "准备部署到 Staging", variant: "body" },
            {
              id: "confirm_btn",
              component: "Button",
              child: "confirm_label",
              variant: "primary",
              action: {
                event: {
                  name: "deploy_confirm",
                  context: { env: { "@path": "/env" } },
                },
              },
            },
            { id: "confirm_label", component: "Text", text: "确认部署" },
          ],
        },
      },
    ],
  });

  return (
    <View class="flex-1 bg-background p-4">
      {renderer?.({
        api: {},
        extensionId: "com.pigcode.ext.a2ui",
        item: () => ({
          id: "t1",
          tool: "RenderUi",
          summary: "部署确认",
          detail: "",
          output: payload,
          status: "done",
          approvalPending: false,
        }),
      })}
      <Text testID="sent-payload">{sentMessages().join("\n")}</Text>
    </View>
  );
}

mount(() => <Fixture />);
