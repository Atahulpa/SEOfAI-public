export default defineAppConfig({
  ui: {
    colors: { primary: 'radar', neutral: 'ink' },
    button: { slots: { base: 'font-medium' } },
    card: { slots: { root: 'rounded-xl bg-(--ui-bg-elevated)/80 backdrop-blur ring-(--ui-border)' } }
  }
})
