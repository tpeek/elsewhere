# Security

Report vulnerabilities privately through the repository Security tab once private reporting is enabled.
Until then, contact the maintainer privately. Keep sensitive evidence out of public issues.

Only publish the contents of `public/`. Keep credentials and test reports outside that directory.
The local server is for development only.

## GitHub setup checklist

- [ ] Confirm Actions is enabled and advanced CodeQL setup is available. Run the scan workflow for JavaScript and GitHub Actions and review findings.
- [ ] Enable the dependency graph, Dependabot alerts and security updates. Weekly version updates are configured in the repository.
- [ ] Enable private vulnerability reporting, secret scanning and push protection where available.
- [ ] After the first successful pull request runs, protect main with the Node job, five browser jobs and both CodeQL jobs. Set a code scanning merge rule for high and critical findings where available.

The Node job fails on high or critical npm advisories. Review lower severity findings in the audit log.
Check failed workflows and scan results before merging dependency updates.
