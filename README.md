<p align="center">
  <img src="public/logo.png" alt="Napkin to Cloud logo" width="120">
</p>

# Napkin to Cloud

**Photograph a hand-drawn architecture sketch. Get back a CloudFormation template that CloudFormation itself has checked, a Well-Architected review and a monthly cost estimate.**

Built for the re:Invent 2026 Attendee Hackathon, *The Scramble*, with Amazon Nova Pro on Amazon Bedrock and AWS CloudFormation.

- **Live demo:** https://iirraybly2bea4wao342jzltje0qbfwn.lambda-url.us-east-1.on.aws/
- **Demo video:** https://youtu.be/QBiSUUxSCvU

![The finished result for a napkin sketch of a photo-resizing pipeline](docs/screenshots/3-result.png)

## The problem

Architecture ideas start as boxes and arrows on whatever is nearby: a napkin, a whiteboard, the back of a badge. Turning that drawing into infrastructure code is slow, and the gap between "we sketched it" and "we can deploy it" is where ideas stall.

Asking a model to write the template is the easy half. The hard half is trust: generated infrastructure code often looks right and is not. Napkin to Cloud closes that gap by letting AWS judge the result. Every template is sent to CloudFormation's own `ValidateTemplate` API, and when CloudFormation rejects it, the exact error goes back to the model to fix.

## What it does

1. **Reads the sketch.** Nova Pro finds each box, label and arrow and matches them to AWS services.
2. **Writes the template.** A complete CloudFormation template appears on screen as it is written, with every arrow turned into a permission, trigger or integration.
3. **Checks it with CloudFormation.** The template goes to the `ValidateTemplate` API. A rejection is sent back to Nova with the error message, up to three times, and the repair history stays visible.
4. **Reviews the design.** Three to five findings against the AWS Well-Architected pillars, ranked by severity, each with a fix.
5. **Estimates the cost.** A per-service monthly estimate with the assumptions stated.

You can upload a photo, take one with the camera, paste one from the clipboard, or try one of three built-in sample sketches.

## Screenshots

These were captured from the running app using the test sketch in [docs/test_image/test_image.png](docs/test_image/test_image.png). That run took 16 seconds and CloudFormation accepted the template on the first attempt.

| Start screen | Template being written live |
|---|---|
| ![Start screen with the upload area and sample sketches](docs/screenshots/1-home.png) | ![Services found and the template streaming in](docs/screenshots/2-writing-template.png) |

The test sketch that produced the result above:

<img src="docs/test_image/test_image.png" alt="Hand-drawn napkin sketch: user, S3 photos, resize Lambda, S3 thumbnails, DynamoDB, SNS alert" width="520">

## How it works

![Architecture diagram showing the six-step flow](docs/diagram/architecture.png)

1. You add a photo of the sketch.
2. The browser shrinks it to a JPEG (1600 px at most) and sends it to the server.
3. The server sends the image and instructions to Nova Pro through the Bedrock `ConverseStream` API. Nova streams back four sections: the services it found, the template, the review and the cost estimate.
4. The server sends the template to CloudFormation `ValidateTemplate`. Nothing is deployed.
5. If CloudFormation rejects the template, the server sends the error back to Nova and asks for a corrected template, then checks again. It stops after three repairs.
6. Each result streams to the page the moment it is ready, so you watch the template being written.

## AWS services used

| Service | What it does here |
|---|---|
| **Amazon Bedrock** | Hosts the model and provides the `ConverseStream` and `Converse` APIs. |
| **Amazon Nova Pro** (`amazon.nova-pro-v1:0`) | Reads the photo and writes the template, review and cost estimate. |
| **AWS CloudFormation** | `ValidateTemplate` is the independent check on every template, and reports the IAM capabilities a deploy would need. |
| **AWS Lambda** | Runs the app as a container behind a public function URL, with response streaming, using the [Lambda Web Adapter](https://github.com/awslabs/aws-lambda-web-adapter). |
| **Amazon ECR** and **AWS CodeBuild** | CodeBuild builds the container image from this repository and stores it in ECR. |
| **AWS IAM** | The server needs only the permissions to invoke the model (`bedrock:InvokeModel`, `bedrock:InvokeModelWithResponseStream`) and `cloudformation:ValidateTemplate`. |

The app itself is a Next.js 16 application (React, TypeScript, Tailwind CSS) using the AWS SDK for JavaScript v3.

## The pattern others can reuse

**Generate, check with the real service, repair.** A model should not mark its own homework. Anything a model generates for AWS can be checked by a free, read-only AWS API before a person relies on it, and the service's error message is the best repair instruction the model can get. The loop lives in one file, [app/api/generate/route.ts](app/api/generate/route.ts), and would work the same way for IAM policies (IAM Access Analyzer policy validation) or Step Functions definitions (`ValidateStateMachineDefinition`).

## Run it yourself

You need Node.js 20 or later and an AWS account with access to Amazon Nova Pro enabled in Bedrock.

```bash
git clone https://github.com/ajitonelsonn/napkin-to-cloud.git
cd napkin-to-cloud
npm install
```

Create a file named `.env.local` in the project folder:

```bash
AWS_ACCESS_KEY_ID=your-access-key
AWS_SECRET_ACCESS_KEY=your-secret-key
AWS_REGION=us-east-1
```

The credentials need this policy:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["bedrock:InvokeModel", "bedrock:InvokeModelWithResponseStream"],
      "Resource": "*"
    },
    {
      "Effect": "Allow",
      "Action": "cloudformation:ValidateTemplate",
      "Resource": "*"
    }
  ]
}
```

Then start it and open http://localhost:3000:

```bash
npm run dev
```

To use a different Bedrock model, set `BEDROCK_MODEL_ID` in `.env.local`. The model must accept images.

## Deployment

The live demo runs on AWS Lambda. The [Dockerfile](Dockerfile) builds the Next.js standalone server and adds the Lambda Web Adapter, so the same image runs on Lambda or any container host. AWS CodeBuild builds the image and pushes it to Amazon ECR, and the Lambda function runs it behind a function URL in `RESPONSE_STREAM` mode. The function's IAM role allows only invoking Nova Pro and `cloudformation:ValidateTemplate`; no access keys are stored in the deployment.

## Project layout

| Path | Contents |
|---|---|
| [app/api/generate/route.ts](app/api/generate/route.ts) | The server route: calls Bedrock, runs the validate-and-repair loop, streams events to the page. |
| [lib/prompt.ts](lib/prompt.ts) | The instructions given to Nova Pro and the parsers for its answer. |
| [components/](components/) | The interface: upload area, progress steps, template viewer, review and cost cards. |
| [public/samples/](public/samples/) | Three sample napkin sketches. |
| [docs/](docs/) | Architecture diagram, screenshots and the test sketch. |

## Limits

- **"Accepted" is not "deployable".** `ValidateTemplate` checks syntax and structure. A template can pass and still fail at deploy time, for example on a property value. The generated templates have not been deployed.
- **The model can misread a sketch.** In the test run shown above, Nova read the arrow from `DYNAMODB` to `SNS ALERT` as coming from `RESIZE LAMBDA`. The app shows every arrow it found so you can catch this.
- **The cost figure is the model's estimate**, not a quote from the AWS Pricing API.
- **The live demo is rate-limited.** It allows eight sketches per visitor every ten minutes, to keep the Bedrock bill bounded, and it may be taken down after judging. The first request after a quiet period takes a few seconds longer while Lambda starts.
- **The sample and test sketches are AI-generated images**, made to look like napkin drawings. The app also works with real photos.

## What we learned

Nova Pro reads handwriting well, but its first draft of a long YAML template is often slightly broken: it drops a space before an intrinsic function (`Role:!GetAtt`) or loses a space of indentation deep inside a resource. CloudFormation rejected two of our first three test templates. Two small automatic fixes now handle the most common slips, and the CloudFormation repair loop catches the rest. The lesson: an independent check from the real service matters more than a cleverer prompt.

## What we would build next

- A **Deploy** button that creates a change set, so CloudFormation checks property values too, and then launches the stack.
- Real prices from the **AWS Pricing API** in place of the model's estimate.
- **Sign-in** on the hosted version, so each person keeps a history of their sketches and templates.

## Repository timeline

The GitHub repository was created during the event on December 3, 2026. The idea, the image assets and a first prototype were prepared earlier the same day.

| Time (PST) | What the screenshot shows |
|---|---|
| 16:05 | [The repository, newly created and empty](docs/screenshoot_proof_empty_and_build_git/Screenshot_empty.png) |
| 16:29 | [The app running locally from the editor](docs/screenshoot_proof_empty_and_build_git/Screenshot_build_on_code.png) |
| 16:30 | [The code pushed to GitHub](docs/screenshoot_proof_empty_and_build_git/Screensshoot_already_build.png) |

## Credits

- AWS service icons are from the official [AWS Architecture Icons](https://aws.amazon.com/architecture/icons/) set.
- Interface icons are from [Lucide](https://lucide.dev) (ISC License).
- The code was written with [Claude Code](https://claude.com/claude-code) as a coding assistant.
