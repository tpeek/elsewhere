# Security

Report vulnerabilities privately through the repository Security tab once private reporting is enabled.
Until then, contact the maintainer privately. Keep sensitive evidence out of public issues.

Only publish the contents of `public/`. Keep credentials and test reports outside that directory.
The local server is for development only.

## GitHub setup checklist

After connecting the intended repository, run `npm run github:setup -- OWNER/REPO` as an administrator. Verify each setting below. Availability depends on visibility and plan. Keep visual comparisons advisory and enforce required checks for administrators too.

- [ ] Confirm Actions is enabled and advanced CodeQL setup is available. Run the scan workflow for JavaScript and GitHub Actions and review findings.
- [ ] Enable the dependency graph, Dependabot alerts and security updates. Weekly version updates are configured in the repository.
- [ ] Enable private vulnerability reporting, secret scanning and push protection where available.
- [ ] After the first successful pull request runs, protect main with the Node job, five browser jobs and both CodeQL jobs. Set a code scanning merge rule for high and critical findings where available.

The Node job fails on high or critical npm advisories. Review lower severity findings in the audit log.
Check failed workflows and scan results before merging dependency updates.

## Local policy

The [preview headers](tools/headers.js) restrict scripts and styles to the same origin,
block embedded objects and framing, and disable unused device permissions.
Review policy changes when adding integrations. Keep secrets outside public/.
Preview headers apply only to the local server. Treat browser reports as potentially sensitive.
