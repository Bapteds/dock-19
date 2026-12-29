export default async ({ page, shot, wait, view }) => {
  await wait(3000); await view(26); await wait(3000);
  const s = await page.evaluate(() => { const s = clan.sim().state; return { kind: s.mission?.kind, caisses: s.mission?.containers.map((c) => c.kind).join(), pos: s.mission?.units.find((u) => u.id === 1)?.pos }; });
  console.log(JSON.stringify(s)); await shot(process.env.NOM);
};
