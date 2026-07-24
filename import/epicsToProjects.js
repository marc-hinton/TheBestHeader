/**
 * Import pipeline: Jira epics -> Trundle projects.
 *
 * This module converts a list of Jira "epic" issues into Trundle project
 * records. Two rules drive the pipeline:
 *
 *   1. Backdating: the created/updated timestamps on the resulting Trundle
 *      project must reflect when the epic actually happened in Jira, not
 *      the moment the import script ran. `created_at` is taken from the
 *      epic's `created` field and `updated_at` from the epic's `updated`
 *      field (falling back to `created` if `updated` is missing).
 *
 *   2. Idempotency: an epic that has already been imported (i.e. its
 *      `jira_issue_id` is already present on one of the existing Trundle
 *      projects) must be skipped so it is never imported twice.
 *
 * The module has no external dependencies so it can be dropped into any
 * runtime (Node.js, a serverless function, a cron job, etc.) that already
 * has access to a list of Jira epics and a list of previously imported
 * Trundle projects.
 */

'use strict';

/**
 * Build the set of jira_issue_id values that have already been imported
 * into Trundle, so they can be skipped on subsequent pipeline runs.
 *
 * @param {Array<Object>} existingProjects Trundle projects already stored.
 * @returns {Set<string|number>}
 */
function getImportedJiraIssueIds(existingProjects) {
  const ids = new Set();

  for (const project of existingProjects || []) {
    if (project && project.jira_issue_id !== undefined && project.jira_issue_id !== null) {
      ids.add(project.jira_issue_id);
    }
  }

  return ids;
}

/**
 * Map a single Jira epic to a Trundle project payload, backdating the
 * created_at/updated_at fields to the epic's original Jira timestamps.
 *
 * @param {Object} epic A Jira epic issue.
 * @returns {Object} A Trundle project record ready to be persisted.
 */
function mapEpicToProject(epic) {
  const createdAt = epic.created;
  // Some epics may never have been updated after creation; fall back to
  // the creation date so updated_at is never left blank/"now".
  const updatedAt = epic.updated || epic.created;

  return {
    jira_issue_id: epic.id,
    name: epic.name || epic.summary || epic.title,
    description: epic.description || '',
    status: epic.status || 'open',
    created_at: createdAt,
    updated_at: updatedAt,
  };
}

/**
 * Run the import pipeline: turn Jira epics into Trundle projects, skipping
 * any epic that has already been imported (matched by jira_issue_id), and
 * backdating created_at/updated_at on every newly created project to the
 * epic's original Jira timestamps.
 *
 * @param {Array<Object>} epics Jira epics fetched from Jira.
 * @param {Array<Object>} existingProjects Trundle projects already imported.
 * @returns {{imported: Array<Object>, skipped: Array<Object>}}
 *   `imported` contains the newly created Trundle project payloads (with
 *   backdated timestamps). `skipped` contains the epics that were not
 *   imported because a project with the same jira_issue_id already exists.
 */
function importEpicsAsProjects(epics, existingProjects) {
  const alreadyImported = getImportedJiraIssueIds(existingProjects);

  const imported = [];
  const skipped = [];

  for (const epic of epics || []) {
    if (alreadyImported.has(epic.id)) {
      skipped.push(epic);
      continue;
    }

    imported.push(mapEpicToProject(epic));
    // Guard against duplicate epics within the same input batch.
    alreadyImported.add(epic.id);
  }

  return { imported, skipped };
}

module.exports = {
  importEpicsAsProjects,
  mapEpicToProject,
  getImportedJiraIssueIds,
};
