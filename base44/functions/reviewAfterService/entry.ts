import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { reviewDelay, reviewIssue, alreadyAsked, makeReview } from '../../shared/reviewRules.js';

Deno.serve(async req => {
  const app = createClientFromRequest(req);
  const user = await app.auth.me().catch(() => null);
  if (!user || user.role !== 'admin') return Response.json({ error:'Forbidden' }, {status:user ? 403 : 401});
  const args = await req.json().catch(() => ({}));
  const skip = reason => Response.json({hours:0,skipped:true,reason});
  if (typeof args.lead_id !== 'string' || !args.lead_id || !['plan','finish'].includes(args.action)) return skip('invalid');
  const sr = app.asServiceRole.entities;
  const [lead] = await sr.Lead.filter({id:args.lead_id});
  if (!lead?.business_id) return skip('no_lead');
  const [b] = await sr.Business.filter({id:lead.business_id});
  const issue = reviewIssue(b,lead,true);
  if (issue) return skip(issue);
  const owner = b.owner_email || b.created_by;
  if (!owner || (lead.owner_email || lead.created_by) !== owner) return skip('owner_mismatch');
  const hours = reviewDelay(b);
  const revision = String(lead.updated_date || lead.created_date || '');
  if (args.action === 'plan') {
    const rows = await sr.DraftMessage.filter({business_id:b.id,lead_id:lead.id,pillar:'review_request'},'-created_date',500);
    if (alreadyAsked(rows)) return skip('duplicate');
    return Response.json({hours, business_id:b.id, due:Date.now()+hours*3600000, revision});
  }
  if (args.business_id !== b.id || ![2,24,72].includes(Number(args.hours)) ||
      !Number.isFinite(Number(args.due)) || Date.now() < Number(args.due) - 1000 ||
      Date.now() - Number(args.due) > 86400000) return skip('outside_window');
  if (args.revision !== revision) return skip('lead_changed');
  const result = await makeReview(sr,b,lead,true);
  if (!result.success) return skip(result.error);
  return Response.json({pending:true});
});
