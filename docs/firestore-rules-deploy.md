# Deploying Firestore rules from GitHub

`.github/workflows/deploy-rules.yml` deploys `firestore.rules` whenever a
change to it lands on `main` (or when you run it from the Actions tab).
It runs the emulator rules tests first and deploys only if they pass.

There's no key to store. GitHub Actions signs in to Google with a
short-lived token through **Workload Identity Federation**, and Google
only accepts it from this repository's `firestore-rules` deployment
environment. The account it acts as can change security rules and
nothing else: it can't read or write any document.

This page is the one-time setup. You need to be an owner of the
`avlstake` Google Cloud project and an admin of the GitHub repository.

## 1. Google Cloud

Run these with the [gcloud CLI](https://cloud.google.com/sdk/docs/install),
signed in as a project owner (`gcloud auth login`). Run them one block at a
time; each is safe to re-run if it says the resource already exists.

Set the names used below:

```bash
PROJECT_ID=avlstake
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
SA="github-rules-deployer@${PROJECT_ID}.iam.gserviceaccount.com"
# The repository's numeric id - unlike its name, it can't be reused by
# someone else if the repo is ever renamed or deleted.
REPO_ID=1344261507
SUBJECT="repo:nbroberg/avl-stake-tools:environment:firestore-rules"
```

Create the service account and give it only what a rules deploy needs:

```bash
gcloud iam service-accounts create github-rules-deployer \
  --project "$PROJECT_ID" \
  --display-name "GitHub Actions: Firestore rules deploy"
```

```bash
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member "serviceAccount:$SA" --role roles/firebaserules.admin
```

```bash
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member "serviceAccount:$SA" --role roles/serviceusage.serviceUsageConsumer
```

(`firebaserules.admin` replaces the rules; `serviceUsageConsumer` lets
the Firebase CLI check the Firestore API is enabled. Neither grants any
access to Firestore data.)

Create the identity pool and a GitHub provider that only trusts this
repository's `firestore-rules` environment:

```bash
gcloud iam workload-identity-pools create github \
  --project "$PROJECT_ID" --location global \
  --display-name "GitHub Actions"
```

```bash
gcloud iam workload-identity-pools providers create-oidc avl-stake-tools \
  --project "$PROJECT_ID" --location global \
  --workload-identity-pool github \
  --display-name "avl-stake-tools" \
  --issuer-uri "https://token.actions.githubusercontent.com" \
  --attribute-mapping "google.subject=assertion.sub,attribute.repository_id=assertion.repository_id" \
  --attribute-condition "assertion.repository_id == '${REPO_ID}' && assertion.sub == '${SUBJECT}'"
```

Let that one environment act as the service account:

```bash
gcloud iam service-accounts add-iam-policy-binding "$SA" \
  --project "$PROJECT_ID" \
  --role roles/iam.workloadIdentityUser \
  --member "principal://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/github/subject/${SUBJECT}"
```

Print the two values GitHub needs:

```bash
echo "GCP_WORKLOAD_IDENTITY_PROVIDER=projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/github/providers/avl-stake-tools"
echo "GCP_RULES_DEPLOYER_SA=${SA}"
```

## 2. GitHub

In the repository, **Settings → Environments → New environment**, named
exactly `firestore-rules`. Then, on that environment:

- **Deployment branches and tags:** choose *Selected branches and tags*
  and add `main`. Nothing else can deploy rules.
- **Required reviewers (recommended):** add yourself. Each rules deploy
  then waits for you to click *Approve* in the Actions run - a last look
  before a change to who can read member data goes live. Leave it off if
  you'd rather rules deploy automatically once tests pass.
- **Environment variables** (variables, not secrets - none of these is
  sensitive on its own):
  - `GCP_WORKLOAD_IDENTITY_PROVIDER` - the first value printed above
  - `GCP_RULES_DEPLOYER_SA` - the second value printed above
  - `FIREBASE_PROJECT_ID` - `avlstake`

## 3. Try it

**Actions → Deploy Firestore rules → Run workflow** on `main`. The test
job runs, then the deploy job (after your approval, if you set one).
A successful run ends with `Deploy complete!`.

If the deploy step fails with a permission error, the message names the
missing permission - it's a Google Cloud role to add to the service
account in step 1, not a change to this workflow.

## Turning it off

Delete the `firestore-rules` environment in GitHub, or remove the
`roles/iam.workloadIdentityUser` binding in step 1. Either one stops
GitHub from deploying rules; you can still deploy by hand with
`npx firebase deploy --only firestore:rules --project avlstake`.
