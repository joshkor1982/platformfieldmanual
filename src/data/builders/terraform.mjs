// The seven Terraform Builder stages tell one story, easy to hard: the
// configuration of a small shop's web app, built up in one repository. You
// install a provider and plan one password, connect a VPC, a subnet and a web
// server by reference, pass the server's size in with a variable, publish the
// password to a deploy script with an output, package the network as a module
// for a staging copy, share the state with a teammate under a lock, and guard
// the bucket that holds customer files. Each stage keeps what the one before
// built, so the board grows into the whole repository: your terminal, the
// registry, sam's terminal and the state bucket outside the fence, the files
// of the configuration inside it, and the module's files in their own fence.
//
// Every `command`, `stdout` and `err` line was captured in a lab from
// Terraform 1.17.3 (hashicorp/terraform:1.17.3), on an 80-column terminal,
// with hashicorp/random 3.9.1 and hashicorp/aws 6.75.0. Stage 1 was also run
// in full on OpenTofu 1.13.13, which behaves the same with its own wording.
// Nothing ran in a cloud: the AWS provider pointed, with mock credentials, at
// moto 5.2.7 (motoserver/moto), a local AWS emulator, through a provider block
// and backend settings that exist only in the lab and are not shown on the
// cards. Where only AWS decides (a subnet range outside its VPC, a VPC ID that
// does not exist), the message says so in plain words, and `err` keeps only
// the lines Terraform itself printed. Sam's apply ran as the user sam on a host named
// sam-laptop, so the Lock Info names sam@sam-laptop; in that recapture every
// plan and apply ran on a Docker network with no route out, so only the
// emulator could answer. IDs, timings, the lock's details and the password
// are from one run. An `err` holds the lines that show the
// mistake, not every line the commands print.

const is = (ref, want) => (get) => get(ref) === want;
const not = (ref, bad) => (get) => get(ref) !== bad;

const DOCS = {
  tf: { label: 'Terraform', href: '/docs/terraform/' },
  aws: { label: 'AWS', href: '/docs/aws/' },
  secrets: { label: 'Secrets', href: '/docs/secrets/' },
  s3: { label: 'Object Storage', href: '/docs/object_storage/' },
};
const ZONE = 'Configuration';

// One place for every part on the shared board: the terminals, the registry
// and the state bucket outside the fence in column 1; the files of the
// production configuration in rows 1 and 2; the staging call and the module's
// files in row 3; storage and the backend in rows 4 and 5.
const AT = {
  term: { x: 1, y: 1, outside: true },
  reg: { x: 1, y: 2, outside: true },
  sam: { x: 1, y: 4, outside: true },
  state: { x: 1, y: 5, outside: true },
  req: { x: 2, y: 1 },
  pw: { x: 3, y: 1 },
  out: { x: 4, y: 1 },
  vpc: { x: 5, y: 1 },
  tfvars: { x: 2, y: 2 },
  vars: { x: 3, y: 2 },
  inst: { x: 4, y: 2 },
  subnet: { x: 5, y: 2 },
  call: { x: 2, y: 3 },
  mvars: { x: 3, y: 3, group: 'modules/network' },
  mmain: { x: 4, y: 3, group: 'modules/network' },
  mout: { x: 5, y: 3, group: 'modules/network' },
  uploads: { x: 2, y: 4 },
  backend: { x: 2, y: 5 },
};

// The parts that recur. Each keeps its kind, name and place in every stage.
const termPart = (yaml, extra = {}) => ({ id: 'term', kind: 'Terminal', name: 'your machine', lang: 'Shell', ...AT.term, fixed: true, yaml, options: {}, ...extra });
const pwPart = (yaml, extra = {}) => ({ id: 'pw', kind: 'Resource', name: 'main.tf', icon: 'key', lang: 'HCL', ...AT.pw, fixed: true, yaml, options: {}, ...extra });
const instPart = (yaml, extra = {}) => ({ id: 'inst', kind: 'Resource', name: 'aws_instance.web', icon: 'server', lang: 'HCL', ...AT.inst, fixed: true, yaml, options: {}, ...extra });
const samPart = (yaml) => ({ id: 'sam', kind: 'Terminal', name: 'sam\'s machine', lang: 'Shell', ...AT.sam, fixed: true, yaml, options: {} });

const PW_TF = `resource "random_password" "db" {
  length  = 24
  special = false
}`;

// ---------- Stage 1: a provider and one resource ----------

const VERSIONS_TF = `terraform {
  required_providers {
    random = {
      source  = "{{source}}"
      version = "{{version}}"
    }
  }
}`;

// What stops first: the source address, which every command but fmt reads.
const sourceStops = (get) => (get('term.first') === 'fmt'
  ? 'terraform fmt only lays out the files, so the mistake waits for terraform plan, which stops with'
  : `terraform ${get('term.first')} stops at the source address, and so does terraform plan, with`);
const S1_LOCKFILE = ["╷", "│ Error: Inconsistent dependency lock file", "│ ", "│ The following dependency selections recorded in the lock file are", "│ inconsistent with the current configuration:", "│   - provider registry.terraform.io/hashicorp/random: required by this configuration but no version is selected", "│ ", "│ To make the initial dependency selections that will initialize the dependency", "│ lock file, run:", "│   terraform init", "╵"];
const PROVIDER_RULES = [
  { uses: ['req.source', 'term.first'], test: not('req.source', 'hashicorp/terraform-provider-random'),
    why: (get) => `${sourceStops(get)} Error: Invalid provider type. The terraform-provider- prefix belongs to the name of the provider's code repository, not to its source address, and Terraform asks: Did you mean "hashicorp/random"?`,
    err: ["╷", "│ Error: Invalid provider type", "│ ", "│   on versions.tf line 4, in terraform:", "│    4:       source  = \"hashicorp/terraform-provider-random\"", "│ ", "│ Provider source \"hashicorp/terraform-provider-random\" has a type with the", "│ prefix \"terraform-provider-\", which isn't valid. Although that prefix is", "│ often used in the names of version control repositories for Terraform", "│ providers, provider source strings should not include it.", "│ ", "│ Did you mean \"hashicorp/random\"?", "╵"] },
  { uses: ['req.source', 'term.first'], test: not('req.source', 'hashicorp/random_password'),
    why: (get) => `${sourceStops(get)} Error: Invalid provider type. A provider type holds only letters, digits and dashes, so random_password cannot be one: it is a resource type. The provider is hashicorp/random.`,
    err: ["╷", "│ Error: Invalid provider type", "│ ", "│   on versions.tf line 4, in terraform:", "│    4:       source  = \"hashicorp/random_password\"", "│ ", "│ Invalid provider type \"random_password\" in source", "│ \"hashicorp/random_password\": must contain only letters, digits, and dashes,", "│ and may not use leading or trailing dashes\"", "╵"] },
  { uses: ['term.first'], test: not('term.first', 'validate'),
    why: 'terraform validate checks each resource against the schema of its provider, and it installs nothing: it stops with Missing required provider and tells you to run terraform init. terraform plan stops too, because the lock file .terraform.lock.hcl records no provider yet. Only terraform init installs providers.',
    err: [...["╷", "│ Error: Missing required provider", "│ ", "│ This configuration requires provider registry.terraform.io/hashicorp/random,", "│ but that provider isn't available. You may be able to install it", "│ automatically by running:", "│   terraform init", "╵"], ...S1_LOCKFILE] },
  { uses: ['term.first'], test: not('term.first', 'fmt'),
    why: 'terraform fmt rewrites the layout of the .tf files and prints the name of each file it changes; here it changes none and prints nothing. It installs nothing, so terraform plan stops with Inconsistent dependency lock file and tells you to run terraform init. Only terraform init installs providers.',
    err: S1_LOCKFILE },
];
// terraform init runs only when you type it, and it gets past the source address only when that is valid.
const initRuns = (get) => get('term.first') === 'init' && get('req.source') === 'hashicorp/random';
const S1_USES = ['term.first', 'req.source'];
const VERSION_RULE = { uses: ['req.version', ...S1_USES], test: is('req.version', '~> 3.9'),
  why: (get) => `${initRuns(get) ? 'terraform init' : 'Once terraform init runs, it'} asks the registry for a hashicorp/random release that ~> 4.0 allows and finds none, because the newest is 3.9.1. It stops with Failed to query available provider packages: no available releases match the given constraints ~> 4.0.`,
  err: ["╷", "│ Error: Failed to query available provider packages", "│ ", "│ Could not retrieve the list of available versions for provider", "│ hashicorp/random: no available releases match the given constraints ~> 4.0", "│ ", "│ To see which modules are currently depending on hashicorp/random and what", "│ versions are specified, run the following command:", "│     terraform providers", "╵"] };
const TYPE_RULES = [
  { uses: ['pw.type', ...S1_USES], test: not('pw.type', 'password'),
    why: (get) => `The type password names a provider whose local name is password, and required_providers declares none, so Terraform looks for hashicorp/password. The registry has no such provider, so ${initRuns(get) ? 'terraform init stops' : 'terraform init will stop'} with Failed to query available provider packages, and terraform plan cannot run.`,
    err: ["╷", "│ Error: Failed to query available provider packages", "│ ", "│ Could not retrieve the list of available versions for provider", "│ hashicorp/password: provider registry registry.terraform.io does not have a", "│ provider named registry.terraform.io/hashicorp/password", "│ ", "│ All modules should specify their required_providers so that external", "│ consumers will get the correct providers when using a module. To see which", "│ modules are currently depending on hashicorp/password, run the following", "│ command:", "│     terraform providers", "╵"] },
  { uses: ['pw.type', 'req.version', ...S1_USES], test: not('pw.type', 'random_passwords'),
    why: (get) => `random_passwords starts with random, so Terraform uses hashicorp/random, but that provider has no resource type random_passwords.${initRuns(get) && get('req.version') === '~> 3.9'
      ? ' terraform init succeeds, and terraform plan stops with Error: Invalid resource type and suggests random_password.'
      : ' Once terraform init installs hashicorp/random, terraform plan will stop with Error: Invalid resource type and suggest random_password.'}`,
    err: ["╷", "│ Error: Invalid resource type", "│ ", "│   on main.tf line 1, in resource \"random_passwords\" \"db\":", "│    1: resource \"random_passwords\" \"db\" {", "│ ", "│ The provider hashicorp/random does not support resource type", "│ \"random_passwords\". Did you mean \"random_password\"?", "╵"] },
];

// ---------- Stage 2: references ----------

const VPC_TF = `# network.tf
resource "aws_vpc" "main" {
  cidr_block = "10.0.0.0/16"
}`;
const SUBNET_TF = `# network.tf, below the VPC
resource "aws_subnet" "app" {
  vpc_id     = {{vpcref}}
  cidr_block = "{{cidr}}"
}`;
const WEB_2 = `# web.tf
resource "aws_instance" "web" {
  ami           = "ami-0123456789abcdef0"
  instance_type = "t3.micro"
  subnet_id     = {{subref}}
}`;

// Terraform checks the web server only once the subnet it reads is valid.
const subnetValid = (get) => !['aws_vpc.main', 'aws_vpc.mian.id'].includes(get('subnet.vpcref')) && get('subnet.cidr') !== '10.0.1.0/33';
const VPC_RULES = [
  { uses: ['subnet.vpcref'], test: not('subnet.vpcref', 'aws_vpc.main'),
    why: 'terraform plan stops with Error: Incorrect attribute value type. aws_vpc.main is the whole VPC object, and Terraform reports: Inappropriate value for attribute "vpc_id": string required, but have object. Name the attribute too: aws_vpc.main.id.',
    err: ["╷", "│ Error: Incorrect attribute value type", "│ ", "│   on network.tf line 6, in resource \"aws_subnet\" \"app\":", "│    6:   vpc_id     = aws_vpc.main", "│     ├────────────────", "│     │ aws_vpc.main is object with 25 attributes", "│ ", "│ Inappropriate value for attribute \"vpc_id\": string required, but have object.", "╵"] },
  { uses: ['subnet.vpcref'], test: not('subnet.vpcref', 'aws_vpc.mian.id'),
    why: 'terraform plan stops with Error: Reference to undeclared resource. The configuration declares no aws_vpc named mian. Terraform checks every address before it plans anything.',
    err: ["╷", "│ Error: Reference to undeclared resource", "│ ", "│   on network.tf line 6, in resource \"aws_subnet\" \"app\":", "│    6:   vpc_id     = aws_vpc.mian.id", "│ ", "│ A managed resource \"aws_vpc\" \"mian\" has not been declared in the root module.", "╵"] },
  { uses: ['subnet.cidr'], test: not('subnet.cidr', '10.0.1.0/33'),
    why: 'The provider rejects the range while Terraform plans, before anything is created: "10.0.1.0/33" is not a valid CIDR block. An IPv4 prefix length is at most /32.',
    err: ["╷", "│ Error: \"10.0.1.0/33\" is not a valid CIDR block: invalid CIDR address: 10.0.1.0/33", "│ ", "│   with aws_subnet.app,", "│   on network.tf line 7, in resource \"aws_subnet\" \"app\":", "│    7:   cidr_block = \"10.0.1.0/33\"", "│ ", "╵"] },
];
const SUB_RULES = [
  { uses: ['inst.subref', 'subnet.vpcref', 'subnet.cidr'], test: not('inst.subref', 'aws_subnet.app.subnet_id'),
    why: (get) => `A subnet exports its ID as id; it has no attribute named subnet_id. subnet_id is the name of the argument on the instance.${subnetValid(get)
      ? ' terraform plan stops with Error: Unsupported attribute.'
      : ' Terraform checks the web server only once the subnet it reads is valid, so after you fix the subnet, terraform plan stops with Error: Unsupported attribute.'}`,
    err: ["╷", "│ Error: Unsupported attribute", "│ ", "│   on web.tf line 4, in resource \"aws_instance\" \"web\":", "│    4:   subnet_id     = aws_subnet.app.subnet_id", "│ ", "│ This object has no argument, nested block, or exported attribute named", "│ \"subnet_id\".", "╵"] },
  { uses: ['inst.subref'], test: not('inst.subref', 'subnet.app.id'),
    why: 'terraform plan stops with Error: Reference to undeclared resource. An address starts with the full resource type, so subnet.app names a resource of type subnet, which the configuration does not declare.',
    err: ["╷", "│ Error: Reference to undeclared resource", "│ ", "│   on web.tf line 4, in resource \"aws_instance\" \"web\":", "│    4:   subnet_id     = subnet.app.id", "│ ", "│ A managed resource \"subnet\" \"app\" has not been declared in the root module.", "╵"] },
];

// Apply-time mistakes: the plan passes, and AWS refuses during apply. A plan
// that fails on the web server's reference applies nothing, so these come last.
const planPasses = (get) => subnetValid(get) && get('inst.subref') === 'aws_subnet.app.id';
const PLAN_USES = ['subnet.vpcref', 'subnet.cidr', 'inst.subref'];
const CREATE_RULES = [
  { uses: PLAN_USES, test: not('subnet.vpcref', '"aws_vpc.main.id"'),
    why: (get) => `The quotes make "aws_vpc.main.id" plain text, not a reference, so Terraform sees no dependency on the VPC.${planPasses(get) ? ' The plan passes, and apply' : ' Once the plan passes, apply'} starts the subnet before the VPC and sends that text to AWS as the VPC ID. No VPC has that ID, so AWS refuses to create the subnet, and apply stops: the password and the VPC exist, the subnet and the web server do not.`,
    err: ["random_password.db: Creating...", "random_password.db: Creation complete after 0s [id=none]", "aws_subnet.app: Creating...", "aws_vpc.main: Creating..."] },
  { uses: PLAN_USES, test: not('subnet.cidr', '10.1.1.0/24'),
    why: (get) => `Terraform and the provider never compare the subnet range with the VPC range${planPasses(get) ? ', so the plan passes' : ''}. Only AWS does, when apply creates the subnet after the VPC: 10.1.1.0/24 lies outside 10.0.0.0/16, AWS refuses it, and apply stops with the VPC built and no subnet or web server.`,
    err: ["random_password.db: Creating...", "random_password.db: Creation complete after 0s [id=none]", "aws_vpc.main: Creating...", "aws_vpc.main: Creation complete after 1s [id=vpc-664273c6a5a757aee]", "aws_subnet.app: Creating..."] },
];

// ---------- Stage 3: variables ----------

const WEB_3 = `# web.tf, built in stage 2
resource "aws_instance" "web" {
  ami           = "ami-0123456789abcdef0"
  instance_type = {{ref}}
  subnet_id     = aws_subnet.app.id
}`;
// What terraform plan reaches: a wrong command line stops it before it reads prod.tfvars;
// a line it cannot parse or a default that breaks its type stops it before web.tf.
const flagOk = (get) => get('term.flag') === '-var-file=prod.tfvars';
const varsOk = (get) => flagOk(get) && get('tfvars.vname') !== 'var.instance_type' && get('vars.vtype') === 'string';
const planStops = (now) => (now ? 'terraform plan stops' : 'Once the earlier errors are fixed, terraform plan will stop');
const FILE_RULES = [
  { uses: ['term.flag'], test: not('term.flag', '-var=prod.tfvars'),
    why: 'terraform plan stops with Error: Invalid -var option. -var takes one name and value, such as -var="instance_type=t3.large", and prod.tfvars is neither. A file of values needs -var-file.',
    err: ["╷", "│ Error: Invalid -var option", "│ ", "│ The given -var option \"prod.tfvars\" is not correctly specified. Must be a", "│ variable name and value separated by an equals sign, like -var=\"key=value\".", "╵", "For more help on using this command, run:", "  terraform plan -help"] },
  { uses: ['term.flag'], test: not('term.flag', 'prod.tfvars'),
    why: 'terraform plan takes no file names as arguments, and stops with Error: Too many command line arguments. Pass the file with -var-file=prod.tfvars.',
    err: ["╷", "│ Error: Too many command line arguments", "│ ", "│ To specify a working directory for the plan, use the global -chdir flag.", "╵", "For more help on using this command, run:", "  terraform plan -help"] },
];
const SET_RULES = [
  { uses: ['tfvars.vname', 'term.flag'], test: not('tfvars.vname', 'var.instance_type'),
    why: (get) => `${flagOk(get) ? 'When terraform plan loads prod.tfvars, it stops' : 'Once -var-file loads prod.tfvars, terraform plan will stop'} at that line with Error: Argument or block definition required. A .tfvars file names a variable bare, with no var. in front.`,
    err: ["╷", "│ Error: Argument or block definition required", "│ ", "│   on prod.tfvars line 2:", "│    2: var.instance_type = \"t3.large\"", "│ ", "│ An argument or block definition is required here. To set an argument, use the", "│ equals sign \"=\" to introduce the argument value.", "╵"] },
  { uses: ['vars.vtype', 'term.flag'], test: not('vars.vtype', 'number'),
    why: (get) => `${planStops(flagOk(get))} with Error: Invalid default value for variable. "t3.micro" is text, and the type constraint says a number is required. An instance type is a string.`,
    err: ["╷", "│ Error: Invalid default value for variable", "│ ", "│   on variables.tf line 3, in variable \"instance_type\":", "│    3:   default = \"t3.micro\"", "│ ", "│ This default value is not compatible with the variable's type constraint: a", "│ number is required.", "╵"] },
  { uses: ['vars.vtype', 'term.flag'], test: not('vars.vtype', 'bool'),
    why: (get) => `${planStops(flagOk(get))} with Error: Invalid default value for variable. "t3.micro" is text, and the type constraint says a bool is required. An instance type is a string.`,
    err: ["╷", "│ Error: Invalid default value for variable", "│ ", "│   on variables.tf line 3, in variable \"instance_type\":", "│    3:   default = \"t3.micro\"", "│ ", "│ This default value is not compatible with the variable's type constraint: a", "│ bool is required.", "╵"] },
  { uses: ['tfvars.vname', 'inst.ref', 'term.flag'], test: is('tfvars.vname', 'instance_type'),
    why: (get) => `${flagOk(get) ? 'terraform plan warns' : 'Once -var-file loads prod.tfvars, terraform plan will warn'} Value for undeclared variable: prod.tfvars sets TF_VAR_instance_type, and no variable has that name. It ignores the line, so instance_type keeps t3.small from the environment${get('inst.ref') === 'var.instance_type'
      && flagOk(get) ? ', and the plan shows instance_type = "t3.micro" -> "t3.small"' : ''}. The TF_VAR_ prefix belongs only on environment variables.`,
    err: ["╷", "│ Warning: Value for undeclared variable", "│ ", "│ The root module does not declare a variable named \"TF_VAR_instance_type\" but", "│ a value was found in file \"prod.tfvars\". If you meant to use this value, add", "│ a \"variable\" block to the configuration.", "│ ", "│ To silence these warnings, use TF_VAR_... environment variables to provide", "│ certain \"global\" settings to all configurations in your organization. To", "│ reduce the verbosity of these warnings, use the -compact-warnings option.", "╵"] },
];
const REF_RULES = [
  { uses: ['inst.ref', 'term.flag', 'tfvars.vname', 'vars.vtype'], test: not('inst.ref', 'variable.instance_type'),
    why: (get) => `${planStops(varsOk(get))} with Error: Reference to undeclared resource. Terraform reads variable.instance_type as a resource of type variable. An input variable is read as var.instance_type.`,
    err: ["╷", "│ Error: Reference to undeclared resource", "│ ", "│   on web.tf line 3, in resource \"aws_instance\" \"web\":", "│    3:   instance_type = variable.instance_type", "│ ", "│ A managed resource \"variable\" \"instance_type\" has not been declared in the", "│ root module.", "╵"] },
  { uses: ['inst.ref', 'term.flag', 'tfvars.vname', 'vars.vtype'], test: not('inst.ref', 'local.instance_type'),
    why: (get) => `${planStops(varsOk(get))} with Error: Reference to undeclared local value. local. reads a value from a locals block, and this configuration declares none. An input variable is read as var.instance_type.`,
    err: ["╷", "│ Error: Reference to undeclared local value", "│ ", "│   on web.tf line 3, in resource \"aws_instance\" \"web\":", "│    3:   instance_type = local.instance_type", "│ ", "│ A local value with the name \"instance_type\" has not been declared.", "╵"] },
];

// ---------- Stage 4: outputs ----------

const OUT_RULES = [
  { uses: ['out.sens', 'out.val', 'term.read'], test: (get) => get('out.sens') === 'true' || get('out.val') === 'random_password.db.id',
    why: (get) => `random_password.db.result is sensitive, and Terraform refuses to publish it from an output that is not marked sensitive = true. terraform apply stops while it plans, so the web server stays t3.micro and the state gets no output: terraform output ${get('term.read')} ${get('term.read') === 'db_password' ? 'warns No outputs found' : 'prints nothing'}.`,
    err: ["Planning failed. Terraform encountered an error while generating this plan.", "╷", "│ Error: Output refers to sensitive values", "│ ", "│   on outputs.tf line 1:", "│    1: output \"db_password\" {", "│ ", "│ To reduce the risk of accidentally exporting sensitive data that was intended", "│ to be only internal, Terraform requires that any root module output", "│ containing sensitive data be explicitly marked as sensitive, to confirm your", "│ intent.", "│ ", "│ If you do intend to export this data, annotate the output value as sensitive", "│ by adding the following argument:", "│     sensitive = true", "╵"] },
  { uses: ['out.val', 'term.read'], test: (get) => !(get('out.val') === 'random_password.db.id' && get('term.read') === '-raw db_password'),
    why: 'random_password keeps the password in result. Its id is always the text none, so the output publishes none, and the deploy script gets the word none instead of the password.',
    err: 'none' },
  { uses: ['out.val', 'term.read'], test: not('out.val', 'random_password.db.id'),
    why: 'random_password keeps the password in result. Its id is always the text none, so the output publishes none, and terraform output db_password prints it in quotes: "none".',
    err: '"none"' },
];
const READ_RULE = { uses: ['term.read', 'out.val', 'out.sens'], test: is('term.read', '-raw db_password'),
  why: (get) => `terraform output db_password prints the value as HCL, so a string comes wrapped in double quotes${get('out.val') === 'random_password.db.result' && get('out.sens') === 'true'
    ? ': "W6Mz4KektF4rJnA9mjEuPMTX"' : ''}. The deploy script would send the quotes as part of the password. -raw prints a string exactly as it is, for scripts.`,
  err: "\"W6Mz4KektF4rJnA9mjEuPMTX\"" };

// ---------- Stage 5: a module ----------

const MODULE_CALL = `# staging/main.tf
module "network" {
  source = "{{src}}"

  {{arg}} = "10.0.0.0/16"
}`;
const WEB_5 = `# staging/main.tf, below the module
resource "aws_instance" "web" {
  ami           = "ami-0123456789abcdef0"
  instance_type = var.instance_type
  subnet_id     = {{ref}}
}`;
const INSTALL_RULES = [
  { uses: ['call.src', 'term.cmd'], test: not('call.src', 'modules/network'),
    why: (get) => `Without ./ or ../ in front, Terraform reads modules/network as the address of a remote module, and terraform ${get('term.cmd')} stops with Error: Invalid module source address, as does terraform plan. Its hint suggests "./modules/network", a folder inside staging/, but the module sits beside staging/, one folder up.`,
    err: ["╷", "│ Error: Invalid module source address", "│ ", "│   on main.tf line 2, in module \"network\":", "│    2:   source = \"modules/network\"", "│ ", "│ Terraform failed to determine your intended installation method for remote", "│ module package \"modules/network\".", "│ ", "│ If you intended this as a path relative to the current module, use", "│ \"./modules/network\" instead. The \"./\" prefix indicates that the address is a", "│ relative filesystem path.", "╵"] },
  { uses: ['term.cmd'], test: is('term.cmd', 'init'),
    why: 'terraform validate reads the module block but installs nothing: it stops with Module not installed, and so does terraform plan. terraform init installs every module the configuration calls, and it is safe to run again.',
    err: ["╷", "│ Error: Module not installed", "│ ", "│   on main.tf line 1:", "│    1: module \"network\" {", "│ ", "│ This module is not yet installed. Run \"terraform init\" to install all modules", "│ required by this configuration.", "╵"] },
];
// What runs: terraform init only when you type it and the source is an address it can read;
// the plan reads the module only once init has installed it.
const initReads = (get) => get('term.cmd') === 'init' && get('call.src') !== 'modules/network';
const installed = (get) => initReads(get) && get('call.src') === '../modules/network' && get('call.arg') === 'cidr_block';
const S5_USES = ['term.cmd', 'call.src', 'call.arg'];
const initStops = (get) => (initReads(get) ? 'terraform init stops' : 'When terraform init runs, it will stop');
const modPlan = (get) => (installed(get) ? 'terraform plan stops' : 'Once terraform init installs the module, terraform plan will stop');
const NOT_INSTALLED = 'So the module is not installed, and terraform plan says Module not installed.';
const SRC_RULES = [
  { uses: ['call.src', 'term.cmd'], test: not('call.src', './modules/network'),
    why: (get) => `./modules/network is a folder inside staging/, and there is none: the module sits beside staging/. ${initStops(get)} with Error: Unreadable module directory. ${NOT_INSTALLED}`,
    err: ["Initializing modules...", "- network in", "╷", "│ Error: Unreadable module directory", "│ ", "│ Unable to evaluate directory symlink: lstat modules: no such file or", "│ directory", "╵", "╷", "│ Error: Unreadable module directory", "│ ", "│ The directory  could not be read for module \"network\" at main.tf:1.", "╵"] },
  { uses: ['call.arg', 'term.cmd', 'call.src'], test: not('call.arg', 'vpc_cidr'),
    why: (get) => `${initStops(get)} when it reads the variables of the module: Error: Unsupported argument. An argument named "vpc_cidr" is not expected here. A module call sets only the variables the module declares. ${NOT_INSTALLED}`,
    err: ["╷", "│ Error: Unsupported argument", "│ ", "│   on main.tf line 4, in module \"network\":", "│    4:   vpc_cidr = \"10.0.0.0/16\"", "│ ", "│ An argument named \"vpc_cidr\" is not expected here.", "╵"] },
  { uses: ['call.arg', 'term.cmd', 'call.src'], test: not('call.arg', 'cidr'),
    why: (get) => `${initStops(get)} when it reads the variables of the module: Error: Unsupported argument. An argument named "cidr" is not expected here. A module call sets only the variables the module declares. ${NOT_INSTALLED}`,
    err: ["╷", "│ Error: Unsupported argument", "│ ", "│   on main.tf line 4, in module \"network\":", "│    4:   cidr = \"10.0.0.0/16\"", "│ ", "│ An argument named \"cidr\" is not expected here.", "╵"] },
];
const MOUT_RULE = { uses: ['mout.outval', ...S5_USES], test: not('mout.outval', 'module.network.aws_subnet.app.id'),
  why: (get) => `${modPlan(get)} with Error: Reference to undeclared module. module.network is the name the caller uses. Inside the module, its own subnet is plain aws_subnet.app, and the module calls no module named network.`,
  err: ["╷", "│ Error: Reference to undeclared module", "│ ", "│   on ../modules/network/outputs.tf line 2, in output \"subnet_id\":", "│    2:   value = module.network.aws_subnet.app.id", "│ ", "│ No module call named \"network\" is declared in module.network.", "╵"] };
const MODREF_RULES = [
  { uses: ['inst.ref', ...S5_USES], test: not('inst.ref', 'aws_subnet.app.id'),
    why: (get) => `${modPlan(get)} with Error: Reference to undeclared resource. aws_subnet.app now lives inside the module, and the staging configuration cannot see it. Read the output of the module: module.network.subnet_id.`,
    err: ["╷", "│ Error: Reference to undeclared resource", "│ ", "│   on main.tf line 10, in resource \"aws_instance\" \"web\":", "│   10:   subnet_id     = aws_subnet.app.id", "│ ", "│ A managed resource \"aws_subnet\" \"app\" has not been declared in the root", "│ module.", "╵"] },
  { uses: ['inst.ref', ...S5_USES], test: not('inst.ref', 'module.network.aws_subnet.app.id'),
    why: (get) => `${modPlan(get)} with Error: Unsupported attribute: module.network is an object with one attribute, subnet_id, and has no attribute named "aws_subnet". A module call exposes only its outputs.`,
    err: ["╷", "│ Error: Unsupported attribute", "│ ", "│   on main.tf line 10, in resource \"aws_instance\" \"web\":", "│   10:   subnet_id     = module.network.aws_subnet.app.id", "│     ├────────────────", "│     │ module.network is object with 1 attribute \"subnet_id\"", "│ ", "│ This object does not have an attribute named \"aws_subnet\".", "╵"] },
  // A whole object is a valid output. It breaks where something reads it as a string.
  { uses: ['mout.outval', ...S5_USES], test: not('mout.outval', 'aws_subnet.app'),
    why: (get) => `The output hands back the whole subnet object, not its ID. The web server reads module.network.subnet_id as a subnet ID, which must be a string. ${modPlan(get)} with Error: Incorrect attribute value type in staging/main.tf. Output the attribute: aws_subnet.app.id.`,
    err: ["╷", "│ Error: Incorrect attribute value type", "│ ", "│   on main.tf line 10, in resource \"aws_instance\" \"web\":", "│   10:   subnet_id     = module.network.subnet_id", "│     ├────────────────", "│     │ module.network.subnet_id is object with 29 attributes", "│ ", "│ Inappropriate value for attribute \"subnet_id\": string required, but have", "│ object.", "╵"] },
];

// ---------- Stage 6: shared state and the lock ----------

const BACKEND_TF = `# backend.tf
terraform {
  backend "s3" {
    bucket       = "amzn-s3-demo-tfstate"
    key          = "{{key}}"
    region       = "eu-west-1"
    use_lockfile = {{lock}}
  }
}`;
const STATE_LISTING = '# Objects in the S3 bucket amzn-s3-demo-tfstate\napp/terraform.tfstate          # this configuration\napp/terraform.tfstate.tflock   # the lock sam holds\ndns/terraform.tfstate          # the DNS records';
const SAM_6 = '# Sam merged a tag for the web server\n# to main and is applying it:\nterraform apply -var-file=prod.tfvars\n# It waits at its yes prompt, holding the lock.';
// With no lock, your plan reads the state before sam's apply writes it, and plans sam's tag again.
const TAG_AGAIN = ["  # aws_instance.web will be updated in-place", "          + \"team\" = \"web\"", "Plan: 0 to add, 1 to change, 0 to destroy."];
const STATE_RULES = [
  { uses: ['backend.key'], test: not('backend.key', 'dns/terraform.tfstate'),
    why: 'The plan reads the state of the DNS configuration. Its zone and record are not in this configuration, so the plan proposes to destroy both, with the note (because ... is not in configuration), and to create all five resources of this configuration from nothing.',
    err: ["  # aws_route53_record.www will be destroyed", "  # (because aws_route53_record.www is not in configuration)", "  # aws_route53_zone.main will be destroyed", "  # (because aws_route53_zone.main is not in configuration)", "Plan: 5 to add, 0 to change, 2 to destroy."] },
  { uses: ['backend.key'], test: not('backend.key', 'terraform.tfstate'),
    why: 'No state exists at terraform.tfstate, so Terraform starts from an empty state. The plan proposes to create all five resources again, although they already exist in AWS.',
    err: ["  # aws_instance.web will be created", "  # aws_s3_bucket.uploads will be created", "  # aws_subnet.app will be created", "  # aws_vpc.main will be created", "  # random_password.db will be created", "Plan: 5 to add, 0 to change, 0 to destroy."] },
  { uses: ['backend.lock'], test: is('backend.lock', 'true'),
    why: 'With use_lockfile = false and no lock table, the S3 backend takes no lock at all: locking is something you turn on. Your plan does not wait. It reads the state while sam\'s apply is still at its prompt, before the tag is written, and plans sam\'s change again as if it were yours: Plan: 0 to add, 1 to change. Two applies run this way can write the state at the same moment, and one run\'s changes go missing from the record.',
    err: TAG_AGAIN },
  { uses: ['term.flag'], test: not('term.flag', '-lock=false'),
    why: '-lock=false skips the lock, and the help for plan calls that dangerous if others might run commands against the same workspace at the same time. Your plan reads the state while sam\'s apply is still at its prompt, before the tag is written, and plans sam\'s change again: Plan: 0 to add, 1 to change. Skip the lock only when you know no other run is active.',
    err: TAG_AGAIN },
  { uses: ['term.flag'], test: not('term.flag', '-refresh=false'),
    why: 'terraform plan stops at once with Error: Error acquiring the state lock. The Lock Info shows sam\'s run: Operation OperationTypeApply, and Who: sam@sam-laptop, the user and machine that hold the lock. -refresh=false skips reading the real objects, but the plan still needs the lock, and without -lock-timeout it does not wait.',
    err: ["╷", "│ Error: Error acquiring the state lock", "│ ", "│ Lock Info:", "│   ID:        2d730cda-e201-48f3-7648-3388d124f950", "│   Path:      amzn-s3-demo-tfstate/app/terraform.tfstate", "│   Operation: OperationTypeApply", "│   Who:       sam@sam-laptop", "│   Version:   1.17.3", "│   Created:   2026-12-23 09:06:00.541474302 +0000 UTC", "│   Info:      ", "│ ", "│ ", "│ Terraform acquires a state lock to protect the state from being written", "│ by multiple users at the same time. Please resolve the issue above and try", "│ again. For most commands, you can disable locking with the \"-lock=false\"", "│ flag, but this is not recommended.", "╵"] },
];

// ---------- Stage 7: the guard ----------

const STORAGE_TF = `# storage.tf. The state and S3 name the
# bucket amzn-s3-demo-uploads.
resource "aws_s3_bucket" "uploads" {
  bucket        = "{{name}}"
  force_destroy = true

  lifecycle {
    {{guard}} = true
  }
}`;
const PLAN_RULES = [
  { uses: ['uploads.name', 'uploads.guard'], test: (get) => !(get('uploads.name') === 'amzn-s3-demo-uploads-v2' && get('uploads.guard') === 'prevent_destroy'),
    why: 'The new name forces replacement, because S3 cannot rename a bucket, and prevent_destroy stops the plan: Error: Instance cannot be destroyed. The guard did its job and nothing changes. Keep the name amzn-s3-demo-uploads; moving the files is a separate job: create the new bucket and copy them first.',
    err: ["╷", "│ Error: Instance cannot be destroyed", "│ ", "│   on storage.tf line 1:", "│    1: resource \"aws_s3_bucket\" \"uploads\" {", "│ ", "│ Resource aws_s3_bucket.uploads has lifecycle.prevent_destroy set, but the", "│ plan calls for this resource to be destroyed. To avoid this error and", "│ continue with the plan, either disable lifecycle.prevent_destroy or reduce", "│ the scope of the plan using the -target option.", "╵"] },
  { uses: ['uploads.name', 'uploads.guard'], test: is('uploads.name', 'amzn-s3-demo-uploads'),
    why: 'The new name forces replacement, because S3 cannot rename a bucket: the plan shows +/- create replacement and then destroy. Applied, it creates an empty amzn-s3-demo-uploads-v2, then destroys the old bucket and, because of force_destroy = true, every customer file in it. Read every plan before you apply it, and keep the name.',
    err: ["+/- create replacement and then destroy", "  # aws_s3_bucket.uploads must be replaced", "+/- resource \"aws_s3_bucket\" \"uploads\" {", "      ~ bucket                      = \"amzn-s3-demo-uploads\" -> \"amzn-s3-demo-uploads-v2\" # forces replacement", "Plan: 1 to add, 0 to change, 1 to destroy."] },
];
const GUARD_RULE = { uses: ['uploads.guard'], test: is('uploads.guard', 'prevent_destroy'),
  why: 'create_before_destroy changes only the order of a replacement: Terraform creates the new bucket first, then destroys the old one with every file in it, because of force_destroy = true. In the lab, a rename with it applied cleanly: amzn-s3-demo-uploads-v2 came up empty, and the old bucket and its invoice were gone. It guards nothing. prevent_destroy = true makes any plan that would destroy the bucket stop with an error.' };

// ---------- The seven stages ----------

export const SCENARIOS = [
  {
    key: 'provider',
    title: 'Install a Provider and Plan One Resource',
    goal: 'terraform plan shows one password to create.',
    story: 'You start the configuration of a shop\'s web app: a folder of .tf files, written in HCL, that describes what should exist. Each resource block in it describes one object Terraform manages. Terraform knows no infrastructure by itself. A provider, a plugin that talks to one system, does the work, and the terraform block says which provider to install and which versions are allowed. terraform init downloads it from the provider registry, and only then can terraform plan show what Terraform would change. You start with hashicorp/random, which makes random values, such as the database password, and needs no cloud account.',
    facts: [
      'A provider source address has the form namespace/type, such as hashicorp/aws. The code of the random provider lives in a Git repository named terraform-provider-random.',
      'The newest hashicorp/random release is 3.9.1. The constraint ~> 3.9 allows 3.9 and any later 3.x release; ~> 4.0 allows only 4.x releases.',
      'hashicorp/random offers resource types such as random_password and random_string. Terraform reads the first word of a resource type, up to the first underscore, as the local name of its provider.',
      'terraform init records the provider versions it picks in the lock file, .terraform.lock.hcl, and every later command checks that file.',
      'Every command here works the same in OpenTofu, the open source fork: type tofu instead of terraform.',
    ],
    success: 'Plan: 1 to add, 0 to change, 0 to destroy. The plan shows # random_password.db will be created, with the result hidden as (sensitive value).',
    learn: [DOCS.tf],
    verb: 'Run terraform plan', output: 'Terminal', zone: ZONE,
    parts: [
      termPart('# In the folder that holds versions.tf\n# and main.tf:\nterraform {{first}}\nterraform plan', { options: { first: ['init', 'validate', 'fmt'] } }),
      { id: 'req', kind: 'Terraform Block', name: 'versions.tf', icon: 'package', lang: 'HCL', ...AT.req, yaml: VERSIONS_TF,
        options: { source: ['hashicorp/random', 'hashicorp/terraform-provider-random', 'hashicorp/random_password'], version: ['~> 3.9', '~> 4.0'] } },
      pwPart('resource "{{type}}" "db" {\n  length  = 24\n  special = false\n}', { fixed: false, options: { type: ['random_password', 'password', 'random_passwords'] } }),
      { id: 'reg', kind: 'Registry', name: 'provider registry', lang: 'Text', ...AT.reg, fixed: true,
        yaml: '# The public registry init downloads from.\nprovider: hashicorp/random\nnewest:   3.9.1\nolder:    3.9.0, 3.8.1, 3.8.0, ...', options: {} },
    ],
    links: [
      { id: 'l_init', from: 'term', to: 'req', label: 'terraform init',
        ok: 'terraform init reads required_providers and installs what it lists.', rules: PROVIDER_RULES },
      { id: 'l_get', from: 'req', to: 'reg', label: 'downloads',
        ok: 'The registry has hashicorp/random 3.9.1, which ~> 3.9 allows. init installs it and records it in .terraform.lock.hcl.', rules: [VERSION_RULE] },
      { id: 'l_prov', from: 'pw', to: 'req', label: 'provider', kind: 'ref',
        ok: 'random_password starts with random, the local name declared in required_providers, so the resource belongs to hashicorp/random.', rules: TYPE_RULES },
    ],
    route: ['l_init', 'l_get', 'l_prov'],
    solution: { 'term.first': 'init', 'req.source': 'hashicorp/random', 'req.version': '~> 3.9', 'pw.type': 'random_password' },
    command: 'terraform {{term.first}}\nterraform plan',
    stdout: ["Initializing the backend...", "", "Initializing provider plugins...", "- Finding hashicorp/random versions matching \"~> 3.9\"...", "- Installing hashicorp/random v3.9.1...", "- Installed hashicorp/random v3.9.1 (signed by HashiCorp)", "", "Terraform has created a lock file .terraform.lock.hcl to record the provider", "selections it made above. Include this file in your version control repository", "so that Terraform can guarantee to make the same selections by default when", "you run \"terraform init\" in the future.", "", "Terraform has been successfully initialized!", "", "You may now begin working with Terraform. Try running \"terraform plan\" to see", "any changes that are required for your infrastructure. All Terraform commands", "should now work.", "", "If you ever set or change modules or backend configuration for Terraform,", "rerun this command to reinitialize your working directory. If you forget, other", "commands will detect it and remind you to do so if necessary.", "", "Terraform used the selected providers to generate the following execution plan.", "Resource actions are indicated with the following symbols:", "  + create", "", "Terraform will perform the following actions:", "", "  # random_password.db will be created", "  + resource \"random_password\" \"db\" {", "      + bcrypt_hash = (sensitive value)", "      + id          = (known after apply)", "      + length      = 24", "      + lower       = true", "      + min_lower   = 0", "      + min_numeric = 0", "      + min_special = 0", "      + min_upper   = 0", "      + number      = true", "      + numeric     = true", "      + result      = (sensitive value)", "      + special     = false", "      + upper       = true", "    }", "", "Plan: 1 to add, 0 to change, 0 to destroy.", "", "───────────────────────────────────────────────────────────────────────────────", "", "Note: You didn't use the -out option to save this plan, so Terraform can't", "guarantee to take exactly these actions if you run \"terraform apply\" now."],
  },
  {
    key: 'references',
    title: 'Connect Resources With References',
    goal: 'terraform apply builds a VPC, a subnet inside it and a web server in that subnet.',
    story: 'The web app runs on AWS. versions.tf now also requires hashicorp/aws, and you add three resources: a VPC, a private network; a subnet, a slice of its address range; and the web server, an EC2 instance. A resource reads an attribute of another resource by its address: type, name, then attribute, as in aws_vpc.main.id. The reference also sets the order: Terraform creates the VPC before the subnet that names it, because the VPC ID does not exist until AWS creates the VPC. You never type an ID like that by hand. The plan of a new instance runs to about 70 lines, so you save the plan to a file with -out, list only its action lines with grep, and apply exactly that file; apply records what it built in the state, terraform.tfstate.',
    facts: [
      'The VPC is aws_vpc.main, with the range 10.0.0.0/16. A subnet range must sit inside the range of its VPC.',
      'Every AWS resource exports its ID as the attribute id. On aws_instance, the argument that takes a subnet ID is called subnet_id.',
      'hashicorp/aws 6.75.0 is installed, and your shell has credentials for a test account. The password from stage 1 is planned but not created yet, so this apply creates it too.',
      'Terraform and the provider check names, types and formats when they plan. They do not ask AWS whether a value makes sense; AWS checks that during apply.',
      'terraform apply tfplan applies the saved plan without asking again, because you reviewed it when you made it.',
    ],
    success: 'Apply complete! Resources: 4 added, 0 changed, 0 destroyed. Terraform created aws_vpc.main, then aws_subnet.app, then aws_instance.web, each after the resource it references.',
    learn: [DOCS.tf, DOCS.aws],
    verb: 'Run terraform apply', output: 'Terminal', zone: ZONE,
    parts: [
      { id: 'vpc', kind: 'Resource', name: 'aws_vpc.main', icon: 'cloud', lang: 'HCL', ...AT.vpc, fixed: true, yaml: VPC_TF, options: {} },
      { id: 'subnet', kind: 'Resource', name: 'aws_subnet.app', icon: 'subnet', lang: 'HCL', ...AT.subnet, yaml: SUBNET_TF,
        options: { vpcref: ['aws_vpc.main.id', 'aws_vpc.main', '"aws_vpc.main.id"', 'aws_vpc.mian.id'], cidr: ['10.0.1.0/24', '10.1.1.0/24', '10.0.1.0/33'] } },
      instPart(WEB_2, { fixed: false, options: { subref: ['aws_subnet.app.id', 'aws_subnet.app.subnet_id', 'subnet.app.id'] } }),
    ],
    links: [
      { id: 'l_vpc', from: 'subnet', to: 'vpc', label: 'vpc_id', kind: 'ref',
        ok: 'aws_vpc.main.id names the VPC\'s ID, and the provider accepts the range 10.0.1.0/24.',
        // The order is the order the tool reports: an undeclared address or a
        // wrong type stops the plan before the provider checks the range.
        rules: VPC_RULES },
      { id: 'l_sub', from: 'inst', to: 'subnet', label: 'subnet_id', kind: 'ref',
        ok: 'aws_subnet.app.id puts the web server in the subnet, so Terraform creates it last.', rules: SUB_RULES },
      { id: 'l_create', from: 'vpc', to: 'subnet', label: 'apply creates',
        ok: 'Apply creates the VPC, then the subnet inside its range, then the web server.', rules: CREATE_RULES },
    ],
    route: ['l_vpc', 'l_sub', 'l_create'],
    solution: { 'subnet.vpcref': 'aws_vpc.main.id', 'subnet.cidr': '10.0.1.0/24', 'inst.subref': 'aws_subnet.app.id' },
    command: 'terraform plan -out=tfplan | grep -E \'#|Plan:\'\nterraform apply tfplan',
    stdout: ["  # aws_instance.web will be created", "  # aws_subnet.app will be created", "  # aws_vpc.main will be created", "  # random_password.db will be created", "Plan: 4 to add, 0 to change, 0 to destroy.", "random_password.db: Creating...", "random_password.db: Creation complete after 0s [id=none]", "aws_vpc.main: Creating...", "aws_vpc.main: Creation complete after 1s [id=vpc-f77177b5936fafa0b]", "aws_subnet.app: Creating...", "aws_subnet.app: Creation complete after 0s [id=subnet-1acfc201b87076d8d]", "aws_instance.web: Creating...", "aws_instance.web: Still creating... [00m10s elapsed]", "aws_instance.web: Creation complete after 10s [id=i-f673880bb617db310]", "", "Apply complete! Resources: 4 added, 0 changed, 0 destroyed."],
  },
  {
    key: 'variables',
    title: 'Pass the Server Size In With a Variable',
    goal: 'The production plan sizes the web server from prod.tfvars.',
    story: 'One configuration serves several environments, so the size of the web server should not be written into web.tf. A variable block declares an input, with its type and a default, and var.<name> reads its value. A .tfvars file sets the values for one environment. Terraform takes each value from several places in a fixed order, so you must know which one wins.',
    facts: [
      'Production runs the web server as t3.large. Your shell profile exports TF_VAR_instance_type=t3.small for every project.',
      'Terraform takes each variable from the last of these that sets it: the default, a TF_VAR_ environment variable, terraform.tfvars, terraform.tfvars.json, *.auto.tfvars files in name order, then each -var and -var-file option in the order you type them.',
      'Terraform loads terraform.tfvars and *.auto.tfvars by itself. Any other file of values needs -var-file. A .tfvars file holds lines of the form name = value, where name is a declared variable.',
      'The web server from stage 2 runs as t3.micro. The provider changes an instance type in place, with a stop and a start.',
    ],
    success: 'Plan: 0 to add, 1 to change, 0 to destroy. The plan shows instance_type = "t3.micro" -> "t3.large", because -var-file beats TF_VAR_instance_type.',
    learn: [DOCS.tf],
    verb: 'Run terraform plan', output: 'Terminal', zone: ZONE,
    parts: [
      termPart('# Your shell profile sets, for every project:\nexport TF_VAR_instance_type=t3.small\n\nterraform plan {{flag}}',
        { options: { flag: ['-var-file=prod.tfvars', '-var=prod.tfvars', 'prod.tfvars'] } }),
      { id: 'tfvars', kind: 'Variables File', name: 'prod.tfvars', icon: 'file', lang: 'HCL', ...AT.tfvars,
        yaml: '# Values for production\n{{vname}} = "t3.large"', options: { vname: ['instance_type', 'var.instance_type', 'TF_VAR_instance_type'] } },
      { id: 'vars', kind: 'Variable', name: 'variables.tf', icon: 'configmap', lang: 'HCL', ...AT.vars,
        yaml: 'variable "instance_type" {\n  type    = {{vtype}}\n  default = "t3.micro"\n}', options: { vtype: ['string', 'number', 'bool'] } },
      instPart(WEB_3, { options: { ref: ['var.instance_type', 'variable.instance_type', 'local.instance_type'] } }),
    ],
    links: [
      { id: 'l_file', from: 'term', to: 'tfvars', label: 'reads',
        ok: '-var-file=prod.tfvars loads the file, and it comes after the environment variable in the order of precedence.', rules: FILE_RULES },
      { id: 'l_set', from: 'tfvars', to: 'vars', label: 'sets',
        ok: 'prod.tfvars sets instance_type, a string variable, to "t3.large".',
        // The order is the order the tool reports: a line prod.tfvars cannot
        // parse stops the run first; next, a default that does not fit its
        // type; a line that sets no declared variable only warns, beside any
        // error in web.tf.
        rules: SET_RULES },
      { id: 'l_var', from: 'inst', to: 'vars', label: 'var.instance_type', kind: 'ref',
        ok: 'var.instance_type gives the web server the value the plan chose.', rules: REF_RULES },
    ],
    route: ['l_file', 'l_set', 'l_var'],
    solution: { 'term.flag': '-var-file=prod.tfvars', 'tfvars.vname': 'instance_type', 'vars.vtype': 'string', 'inst.ref': 'var.instance_type' },
    command: 'terraform plan {{term.flag}}',
    stdout: ["random_password.db: Refreshing state... [id=none]", "aws_vpc.main: Refreshing state... [id=vpc-68770c2abbea67143]", "aws_subnet.app: Refreshing state... [id=subnet-3d704800504a87d64]", "aws_instance.web: Refreshing state... [id=i-f6cda4acd4163ec9c]", "", "Terraform used the selected providers to generate the following execution plan.", "Resource actions are indicated with the following symbols:", "  ~ update in-place", "", "Terraform will perform the following actions:", "", "  # aws_instance.web will be updated in-place", "  ~ resource \"aws_instance\" \"web\" {", "        id                                   = \"i-f6cda4acd4163ec9c\"", "      ~ instance_type                        = \"t3.micro\" -> \"t3.large\"", "        tags                                 = {}", "        # (39 unchanged attributes hidden)", "", "        # (4 unchanged blocks hidden)", "    }", "", "Plan: 0 to add, 1 to change, 0 to destroy.", "", "───────────────────────────────────────────────────────────────────────────────", "", "Note: You didn't use the -out option to save this plan, so Terraform can't", "guarantee to take exactly these actions if you run \"terraform apply\" now."],
  },
  {
    key: 'outputs',
    title: 'Publish the Password to the Deploy Script With an Output',
    goal: 'terraform apply resizes the web server, and the deploy script reads the database password, exactly as it is.',
    story: 'The deploy script sets up the database with the password from stage 1, and it gets the value from Terraform. An output block publishes a value after apply, into the state, and terraform output prints it. A value can be sensitive, a secret Terraform hides in plans and logs; a provider marks its secrets that way, and Terraform keeps the mark on everything built from them.',
    facts: [
      'random_password keeps the password it made in the attribute result, which the provider marks sensitive. Its id is always the text none.',
      'An output that publishes a sensitive value must say sensitive = true. Terraform then shows it as (sensitive value) in plans and <sensitive> in the list of outputs.',
      'terraform output NAME prints the value as HCL: a string comes in double quotes. terraform output -raw NAME prints a string exactly as it is, with no quotes and no newline, for scripts. Both print sensitive values.',
      'terraform apply shows the plan and asks for yes before it changes anything. The plan from stage 3 is still waiting: the web server becomes t3.large.',
    ],
    success: 'Apply complete! Resources: 0 added, 1 changed, 0 destroyed. The output list shows db_password = <sensitive>, and terraform output -raw hands the script the 24 characters of the password, with no quotes.',
    learn: [DOCS.tf, DOCS.secrets],
    verb: 'Run terraform apply', output: 'Terminal', zone: ZONE,
    parts: [
      termPart('# The deploy script runs:\nterraform apply -var-file=prod.tfvars\nterraform output {{read}}', { options: { read: ['-raw db_password', 'db_password'] } }),
      { id: 'out', kind: 'Output', name: 'outputs.tf', icon: 'file', lang: 'HCL', ...AT.out,
        yaml: 'output "db_password" {\n  value     = {{val}}\n  sensitive = {{sens}}\n}', options: { val: ['random_password.db.result', 'random_password.db.id'], sens: ['true', 'false'] } },
      pwPart(`# main.tf, from stage 1. No cloud account needed.\n${PW_TF}`),
    ],
    links: [
      { id: 'l_out', from: 'out', to: 'pw', label: 'value', kind: 'ref',
        ok: 'The output publishes random_password.db.result and is marked sensitive, so plans show (sensitive value).', rules: OUT_RULES },
      { id: 'l_read', from: 'term', to: 'out', label: 'terraform output',
        ok: 'terraform output -raw prints the password exactly as it is, for the script.', rules: [READ_RULE] },
    ],
    route: ['l_out', 'l_read'],
    solution: { 'out.val': 'random_password.db.result', 'out.sens': 'true', 'term.read': '-raw db_password' },
    command: 'terraform apply -var-file=prod.tfvars\nterraform output {{term.read}}',
    // The yes after Enter a value is what you type at the prompt.
    stdout: ["random_password.db: Refreshing state... [id=none]", "aws_vpc.main: Refreshing state... [id=vpc-68770c2abbea67143]", "aws_subnet.app: Refreshing state... [id=subnet-3d704800504a87d64]", "aws_instance.web: Refreshing state... [id=i-f6cda4acd4163ec9c]", "", "Terraform used the selected providers to generate the following execution plan.", "Resource actions are indicated with the following symbols:", "  ~ update in-place", "", "Terraform will perform the following actions:", "", "  # aws_instance.web will be updated in-place", "  ~ resource \"aws_instance\" \"web\" {", "        id                                   = \"i-f6cda4acd4163ec9c\"", "      ~ instance_type                        = \"t3.micro\" -> \"t3.large\"", "        tags                                 = {}", "        # (39 unchanged attributes hidden)", "", "        # (4 unchanged blocks hidden)", "    }", "", "Plan: 0 to add, 1 to change, 0 to destroy.", "", "Changes to Outputs:", "  + db_password = (sensitive value)", "", "Do you want to perform these actions?", "  Terraform will perform the actions described above.", "  Only 'yes' will be accepted to approve.", "", "  Enter a value: yes", "aws_instance.web: Modifying... [id=i-f6cda4acd4163ec9c]", "aws_instance.web: Still modifying... [id=i-f6cda4acd4163ec9c, 00m10s elapsed]", "aws_instance.web: Still modifying... [id=i-f6cda4acd4163ec9c, 00m20s elapsed]", "aws_instance.web: Modifications complete after 20s [id=i-f6cda4acd4163ec9c]", "", "Apply complete! Resources: 0 added, 1 changed, 0 destroyed.", "", "Outputs:", "", "db_password = <sensitive>", "W6Mz4KektF4rJnA9mjEuPMTX"],
  },
  {
    key: 'modules',
    title: 'Package the Network as a Module',
    goal: 'The staging configuration calls the network module and puts its web server in the subnet the module builds.',
    story: 'You build a second environment, staging, from the same code. The VPC and subnet move into a module: a folder of .tf files that any configuration can call, like a function. A module block names the folder in source and sets the input variables of the module. The module hands values back through outputs, which the caller reads as module.<name>.<output>.',
    facts: [
      'The repository holds three folders side by side: prod (the configuration you built so far), staging and modules/network. You run every command in staging/.',
      'A local module path starts with ./ (this folder) or ../ (the folder above). Without either, Terraform reads source as the address of a remote module.',
      'terraform init installs every module a configuration calls; run it again after you add or change a module block.',
      'Resources inside a module are private. The caller sees only the outputs of the module. Inside the module, its own resources have plain addresses such as aws_subnet.app.',
      'Staging has its own empty state. Production keeps its own network.tf for now: moving resources that already exist into a module takes moved blocks, which tell Terraform that an object changed its address; without them the plan destroys and creates the objects again.',
    ],
    success: 'Plan: 3 to add, 0 to change, 0 to destroy: aws_instance.web, module.network.aws_subnet.app and module.network.aws_vpc.main.',
    learn: [DOCS.tf],
    verb: 'Run terraform plan', output: 'Terminal', zone: ZONE,
    parts: [
      termPart('# In staging/. The providers are installed.\n# You just added the module block.\nterraform {{cmd}}\nterraform plan -out=tfplan | grep -E \'#|Plan:\'',
        { options: { cmd: ['init', 'validate'] } }),
      { id: 'call', kind: 'Module', name: 'module.network', icon: 'package', lang: 'HCL', ...AT.call, yaml: MODULE_CALL,
        options: { src: ['../modules/network', 'modules/network', './modules/network'], arg: ['cidr_block', 'vpc_cidr', 'cidr'] } },
      { id: 'mvars', kind: 'Variable', name: 'network/variables.tf', icon: 'configmap', lang: 'HCL', ...AT.mvars, fixed: true,
        yaml: '# modules/network/variables.tf\nvariable "cidr_block" {\n  type        = string\n  description = "The range of the VPC."\n}', options: {} },
      { id: 'mmain', kind: 'Resource', name: 'network/main.tf', icon: 'subnet', lang: 'HCL', ...AT.mmain, fixed: true,
        yaml: '# modules/network/main.tf\nresource "aws_vpc" "main" {\n  cidr_block = var.cidr_block\n}\n\nresource "aws_subnet" "app" {\n  vpc_id     = aws_vpc.main.id\n  cidr_block = cidrsubnet(var.cidr_block, 8, 1)\n}', options: {} },
      { id: 'mout', kind: 'Output', name: 'network/outputs.tf', icon: 'file', lang: 'HCL', ...AT.mout,
        yaml: '# modules/network/outputs.tf\noutput "subnet_id" {\n  value = {{outval}}\n}', options: { outval: ['aws_subnet.app.id', 'aws_subnet.app', 'module.network.aws_subnet.app.id'] } },
      instPart(WEB_5, { options: { ref: ['module.network.subnet_id', 'aws_subnet.app.id', 'module.network.aws_subnet.app.id'] } }),
    ],
    links: [
      { id: 'l_install', from: 'term', to: 'call', label: 'terraform init',
        ok: 'terraform init finds the module in ../modules/network and records it, so plan can read it.', rules: INSTALL_RULES },
      { id: 'l_src', from: 'call', to: 'mvars', label: 'source and inputs',
        ok: 'source finds the module folder, and the call sets cidr_block, the one variable the module declares.', rules: SRC_RULES },
      { id: 'l_mout', from: 'mout', to: 'mmain', label: 'value', kind: 'ref',
        ok: 'The output hands back the ID of the subnet, a string.', rules: [MOUT_RULE] },
      { id: 'l_modref', from: 'inst', to: 'call', label: 'module.network.subnet_id', kind: 'ref', needs: ['mout'],
        ok: 'The web server reads the output of the module, so Terraform builds the subnet first.', rules: MODREF_RULES },
    ],
    // The module's output comes before the web server's reference: with both
    // wrong, an undeclared module inside the module is the error you see.
    route: ['l_install', 'l_src', 'l_mout', 'l_modref'],
    solution: { 'term.cmd': 'init', 'call.src': '../modules/network', 'call.arg': 'cidr_block', 'mout.outval': 'aws_subnet.app.id', 'inst.ref': 'module.network.subnet_id' },
    command: 'terraform {{term.cmd}}\nterraform plan -out=tfplan | grep -E \'#|Plan:\'',
    stdout: ["Initializing the backend...", "", "Initializing modules...", "- network in ../modules/network", "", "Initializing provider plugins...", "- Reusing version 3.9.1 of hashicorp/random from the dependency lock file", "- Reusing version 6.75.0 of hashicorp/aws from the dependency lock file", "- Using previously-installed hashicorp/random v3.9.1", "- Using previously-installed hashicorp/aws v6.75.0", "", "Terraform has been successfully initialized!", "", "You may now begin working with Terraform. Try running \"terraform plan\" to see", "any changes that are required for your infrastructure. All Terraform commands", "should now work.", "", "If you ever set or change modules or backend configuration for Terraform,", "rerun this command to reinitialize your working directory. If you forget, other", "commands will detect it and remind you to do so if necessary.", "  # aws_instance.web will be created", "  # module.network.aws_subnet.app will be created", "  # module.network.aws_vpc.main will be created", "Plan: 3 to add, 0 to change, 0 to destroy."],
  },
  {
    key: 'state',
    title: 'Share the State and Wait for the Lock',
    goal: 'Your plan waits for the apply sam is running, then reads the state sam left and finds nothing to change.',
    story: 'The state is the record of what Terraform built, and every plan compares the code with it. In a team it lives in one place: a backend stores it, here an S3 bucket, so everyone plans against the same record. Every plan and apply takes a lock on the state first, and a run that finds the lock taken must wait, or two runs could change the state at once. Sam merged a tag, a label on an AWS resource, for the web server to main and is applying it. You pull main, write backend.tf in a fresh clone of the production configuration, and plan.',
    facts: [
      'Each configuration keeps its state under its own key, the name of the object in the state bucket. The bucket names start with amzn-s3-demo-, the prefix AWS reserves for examples.',
      'With use_lockfile = true, a run takes the lock by writing the object <key>.tflock beside the state and deletes it when it ends. Without use_lockfile, and with no lock table, the S3 backend does not lock.',
      'A run that finds the lock taken stops at once with Error acquiring the state lock, unless -lock-timeout tells it to wait that long. Sam\'s apply holds the lock until sam answers yes and it finishes, a few minutes.',
      'The production configuration holds five resources: the password, the VPC, the subnet, the web server and the uploads bucket. Your clone of main has sam\'s tag too.',
      '-refresh=false skips reading the real objects in AWS. -lock=false skips the lock.',
      'Your fresh clone holds no state of its own. terraform init sets up the backend and installs the providers.',
    ],
    success: 'Acquiring state lock. This may take a few moments... When sam\'s apply ends, your plan takes the lock, reads the state with sam\'s tag in it and reports No changes.',
    learn: [DOCS.tf, DOCS.s3],
    verb: 'Run terraform plan', output: 'Terminal', zone: ZONE,
    parts: [
      termPart('# A fresh clone of main, with backend.tf:\nterraform init\nterraform plan -var-file=prod.tfvars {{flag}}',
        { options: { flag: ['-lock-timeout=10m', '-lock=false', '-refresh=false'] } }),
      samPart(SAM_6),
      { id: 'backend', kind: 'Backend', name: 'backend.tf', icon: 'lock', lang: 'HCL', ...AT.backend, yaml: BACKEND_TF,
        options: { key: ['app/terraform.tfstate', 'dns/terraform.tfstate', 'terraform.tfstate'], lock: ['true', 'false'] } },
      { id: 'state', kind: 'State Bucket', name: 'amzn-s3-demo-tfstate', icon: 'database', lang: 'Bucket Listing', ...AT.state, fixed: true, yaml: STATE_LISTING, options: {} },
    ],
    links: [
      { id: 'l_state', from: 'term', to: 'state', label: 'lock and state', needs: ['backend'],
        ok: 'Your plan finds the lock sam holds and waits. When the apply ends, it takes the lock and reads app/terraform.tfstate as sam left it.',
        // The key comes first: with another key there is no lock to share,
        // and the messages about waiting would not hold.
        rules: STATE_RULES },
      { id: 'l_key', from: 'backend', to: 'state', label: 'key', kind: 'ref',
        ok: 'backend.tf names the bucket, the key app/terraform.tfstate and the lock file.', rules: [] },
      { id: 'l_hold', from: 'sam', to: 'state', label: 'holds the lock', kind: 'ref',
        ok: 'Sam\'s apply holds app/terraform.tfstate.tflock until it ends.', rules: [] },
    ],
    route: ['l_state'],
    solution: { 'term.flag': '-lock-timeout=10m', 'backend.key': 'app/terraform.tfstate', 'backend.lock': 'true' },
    command: 'terraform init\nterraform plan -var-file=prod.tfvars {{term.flag}}',
    stdout: ["Initializing the backend...", "", "Successfully configured the backend \"s3\"! Terraform will automatically", "use this backend unless the backend configuration changes.", "", "Initializing provider plugins...", "- Finding hashicorp/aws versions matching \"~> 6.75\"...", "- Finding hashicorp/random versions matching \"~> 3.9\"...", "- Installing hashicorp/aws v6.75.0...", "- Installed hashicorp/aws v6.75.0 (signed by HashiCorp)", "- Installing hashicorp/random v3.9.1...", "- Installed hashicorp/random v3.9.1 (signed by HashiCorp)", "", "Terraform has created a lock file .terraform.lock.hcl to record the provider", "selections it made above. Include this file in your version control repository", "so that Terraform can guarantee to make the same selections by default when", "you run \"terraform init\" in the future.", "", "Terraform has been successfully initialized!", "", "You may now begin working with Terraform. Try running \"terraform plan\" to see", "any changes that are required for your infrastructure. All Terraform commands", "should now work.", "", "If you ever set or change modules or backend configuration for Terraform,", "rerun this command to reinitialize your working directory. If you forget, other", "commands will detect it and remind you to do so if necessary.", "Acquiring state lock. This may take a few moments...", "random_password.db: Refreshing state... [id=none]", "aws_vpc.main: Refreshing state... [id=vpc-5daaa73ecfeabbbef]", "aws_s3_bucket.uploads: Refreshing state... [id=amzn-s3-demo-uploads]", "aws_subnet.app: Refreshing state... [id=subnet-f7c05ba9d6df1ddf1]", "aws_instance.web: Refreshing state... [id=i-10747ffb8f1145d52]", "", "No changes. Your infrastructure matches the configuration.", "", "Terraform has compared your real infrastructure against your configuration and", "found no differences, so no changes are needed."],
  },
  {
    key: 'guard',
    title: 'Guard the Bucket That Holds Customer Files',
    goal: 'Your plan changes nothing, and any plan that would destroy the uploads bucket stops with an error.',
    story: 'The uploads bucket holds customer files that exist nowhere else. Your branch renames it to fit a new naming scheme, and adds a lifecycle block, settings that change how Terraform treats a resource rather than the resource itself. A rename that looks harmless in code can destroy the bucket in AWS, so you read the plan and add a guard.',
    facts: [
      'S3 cannot rename a bucket. The provider marks bucket as forces replacement: a new name destroys the old bucket and creates a new one.',
      'force_destroy = true, recorded in the state long ago, lets Terraform destroy a bucket that still holds objects by deleting the objects first. Those objects cannot be recovered.',
      'prevent_destroy = true makes Terraform refuse any plan that would destroy the resource, for as long as the setting stays in the configuration. It is not a backup: delete the resource block and the guard goes with it, and it does nothing about a delete in the AWS console. Versioning and backups keep the data.',
      'create_before_destroy = true makes a replacement create the new object before it destroys the old one.',
      'The state and S3 name the bucket amzn-s3-demo-uploads. Sam\'s apply from stage 6 has finished.',
    ],
    success: 'No changes. Your infrastructure matches the configuration. The bucket keeps its name, and prevent_destroy stops any later plan that would destroy it.',
    learn: [DOCS.tf, DOCS.s3],
    verb: 'Run terraform plan', output: 'Terminal', zone: ZONE,
    parts: [
      termPart('# Your branch, after terraform init:\nterraform plan -var-file=prod.tfvars'),
      samPart('# Any later run of this configuration, such\n# as sam\'s next apply from main.\nterraform apply -var-file=prod.tfvars'),
      { id: 'uploads', kind: 'Resource', name: 'storage.tf', icon: 'disk', lang: 'HCL', ...AT.uploads, yaml: STORAGE_TF,
        options: { name: ['amzn-s3-demo-uploads', 'amzn-s3-demo-uploads-v2'], guard: ['prevent_destroy', 'create_before_destroy'] } },
    ],
    links: [
      { id: 'l_plan', from: 'term', to: 'uploads', label: 'plan',
        ok: 'The bucket keeps the name amzn-s3-demo-uploads, which matches the state, so the plan leaves it alone.', rules: PLAN_RULES },
      { id: 'l_guard', from: 'sam', to: 'uploads', label: 'must never destroy', kind: 'deny',
        ok: 'prevent_destroy = true: any plan from this configuration that would destroy the uploads bucket stops with an error before anything is destroyed. It catches a mistake in a plan; backups still protect the files.',
        rules: [GUARD_RULE] },
    ],
    route: ['l_plan'],
    solution: { 'uploads.name': 'amzn-s3-demo-uploads', 'uploads.guard': 'prevent_destroy' },
    command: 'terraform plan -var-file=prod.tfvars',
    stdout: ["random_password.db: Refreshing state... [id=none]", "aws_vpc.main: Refreshing state... [id=vpc-5daaa73ecfeabbbef]", "aws_s3_bucket.uploads: Refreshing state... [id=amzn-s3-demo-uploads]", "aws_subnet.app: Refreshing state... [id=subnet-f7c05ba9d6df1ddf1]", "aws_instance.web: Refreshing state... [id=i-10747ffb8f1145d52]", "", "No changes. Your infrastructure matches the configuration.", "", "Terraform has compared your real infrastructure against your configuration and", "found no differences, so no changes are needed."],
  },
];

// The pack the Builder pages read. Every file in this folder exports one.
export const PACK = {
  key: 'terraform',
  order: 17,
  title: 'Terraform Builder',
  // The seven stages build one repository: each keeps what the last one built.
  grows: true,
  blurb: 'Wire providers, references, variables, outputs, a module and shared state into one app that plans cleanly.',
  topics: ['terraform'],
  scenarios: SCENARIOS,
};
