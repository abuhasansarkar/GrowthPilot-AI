import type { Pool } from "pg";
export async function finishChannelFixture(
  pool: Pool,
  workspace: string,
  publication: string,
) {
  const url = new URL(process.env.MIGRATION_DATABASE_URL!);
  if (
    process.env.APP_ENV !== "local" ||
    process.env.DEMO_ENABLED !== "true" ||
    process.env.LIVE_PUBLISH_ENABLED === "true" ||
    !["127.0.0.1", "localhost"].includes(url.hostname)
  )
    throw Error("Local fixtures only");
  return (
    await pool.query(
      `WITH closed AS (
UPDATE publications p SET status='cancelled',revision=p.revision+1,updated_at=now(),
reason='Synthetic Threads test finished',
history=p.history||jsonb_build_array(jsonb_build_object('at',now(),'action','cancelled','text','Recorded response test finished. No resend.'))
FROM reviews r,workspaces w,outbox o,"user" u
WHERE p.workspace_id=$1::uuid AND p.id=$2::uuid AND p.status='uncertain' AND p.receipt IS NULL
AND r.workspace_id=p.workspace_id AND r.id=p.review_id AND r.hash='fixture' AND r.delivery->>'status'='uncertain'
AND w.workspace_id=p.workspace_id AND w.name='Live fixture'
AND o.publication_id=p.id AND o.state='done' AND u.id=p.actor AND u.email=u.id||'@example.test'
AND p.local='2030-01-08T10:00' AND r.snapshot#>>'{channel,network}'='threads'
AND r.snapshot#>>'{item,cta}'='https://shop.growthpilot-fixture.test/quote'
RETURNING p.review_id)
UPDATE reviews SET delivery=NULL,version=version+1,updated_at=now()
WHERE workspace_id=$1::uuid AND id IN (SELECT review_id FROM closed)`,
      [workspace, publication],
    )
  ).rowCount;
}
export async function finishDemo(pool: Pool, workspace: string) {
  if (
    process.env.APP_ENV !== "local" ||
    process.env.DEMO_ENABLED !== "true" ||
    process.env.LIVE_PUBLISH_ENABLED === "true"
  )
    throw Error("Local fixtures only");
  return (
    await pool.query(
      `WITH fixture AS (select p.id,p.review_id  from publications p join reviews r on r.id=p.review_id and r.workspace_id=p.workspace_id join workspaces w on w.workspace_id=p.workspace_id join outbox o on o.publication_id=p.id join "user" u on u.id=p.actor where p.status='uncertain' and w.name='Delivery fixture' and o.state='done' and r.hash='fixture' and u.email=u.id||'@example.test' and p.local='2030-01-08T10:00' AND r.snapshot#>>'{facebook,simulated}'='true' and r.delivery->>'status'='uncertain' and p.receipt is null and p.workspace_id=$1::uuid),
closed AS (UPDATE publications SET status='cancelled',revision=revision+1,updated_at=now(),reason='Local delivery fixture finished', history=history||jsonb_build_array(jsonb_build_object('at',now(),'action','cancelled','text','Synthetic uncertain-delivery test completed. No resend.')) WHERE id IN (SELECT id FROM fixture) returning review_id)
UPDATE reviews SET delivery=null,version=version+1,updated_at=now() where id in (select review_id from closed)`,
      [workspace],
    )
  ).rowCount;
}
