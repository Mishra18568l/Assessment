const { z } = require('zod');
const jobService = require('../services/jobService');
const { isPublicHttpUrl } = require('../utils/http');

const dispatchSchema = z.object({
  destinationUrl: z.string().url(),
  eventId: z.string().min(1).max(255),
  payload: z.record(z.unknown())
});

async function dispatch(req, res, next) {
  try {
    const parsed = dispatchSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid request body', details: parsed.error.flatten() });
    const { destinationUrl, eventId, payload } = parsed.data;
    if (!isPublicHttpUrl(destinationUrl)) return res.status(400).json({ error: 'destinationUrl must be a public HTTP or HTTPS URL' });
    const host = new URL(destinationUrl).hostname.toLowerCase();
    const job = await jobService.createJob({ eventId, destinationUrl, destinationHost: host, payload });
    return res.status(202).json({ status: 'queued', jobId: job.id });
  } catch (err) { next(err); }
}

async function getJob(req, res, next) {
  try {
    const job = await jobService.getJob(req.params.id);
    if (!job) return res.status(404).json({ error: 'Job not found' });
    res.json(job);
  } catch (err) { next(err); }
}

async function getAttempts(req, res, next) {
  try {
    const job = await jobService.getJob(req.params.id);
    if (!job) return res.status(404).json({ error: 'Job not found' });
    res.json(await jobService.getAttempts(req.params.id));
  } catch (err) { next(err); }
}
module.exports = { dispatch, getJob, getAttempts };
