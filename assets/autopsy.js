/* Bill Autopsy: reads an AWS cost file in the browser and finds waste.
   Nothing is uploaded. Checks follow aws-finops-platform / aws-finops-agentic
   (github.com/abdihakim-said), adapted to work from billing lines only. */
(function () {
  "use strict";

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  var plural = function (n, w) { return n + " " + w + (n === 1 ? "" : "s"); };
  var money = function (n, dp) {
    var d = dp === undefined ? (Math.abs(n) < 10 ? 2 : 0) : dp;
    return "$" + Number(n).toLocaleString("en-GB", { minimumFractionDigits: d, maximumFractionDigits: d });
  };

  /* ---------- CSV ---------- */
  function parseCSV(text) {
    var rows = [], row = [], field = "", i = 0, q = false, c;
    if (text.charCodeAt(0) === 0xfeff) i = 1;
    for (; i < text.length; i++) {
      c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
        else field += c;
      } else if (c === '"') q = true;
      else if (c === ",") { row.push(field); field = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(field); field = "";
        if (row.length > 1 || row[0] !== "") rows.push(row);
        row = [];
      } else field += c;
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  var num = function (v) {
    if (v === undefined || v === null) return 0;
    var n = parseFloat(String(v).replace(/[$,£€\s]/g, ""));
    return isFinite(n) ? n : 0;
  };

  /* Turn any supported file into {lines:[{usageType, product, cost, amount, owner, month}], months, format} */
  function normalise(rows) {
    if (!rows.length) throw new Error("The file is empty.");
    var h = rows[0].map(function (x) { return x.trim(); });
    var low = h.map(function (x) { return x.toLowerCase(); });
    var find = function (names) {
      for (var n = 0; n < names.length; n++) { var k = low.indexOf(names[n].toLowerCase()); if (k >= 0) return k; }
      return -1;
    };

    // Cost Explorer export: columns like "EC2-Instances($)" or "USE1-NatGateway-Bytes($)"
    var dollarCols = h.filter(function (x) { return /\(\$\)$/.test(x); }).length;
    if (dollarCols >= 2) {
      var dataRows = rows.slice(1).filter(function (r) { return r[0] && !/total/i.test(r[0]); });
      var totalRow = rows.slice(1).find(function (r) { return r[0] && /total/i.test(r[0]); });
      var months = Math.max(1, dataRows.length);
      var lines = [];
      h.forEach(function (name, k) {
        if (k === 0 || !/\(\$\)$/.test(name) || /^total/i.test(name)) return;
        var label = name.replace(/\(\$\)$/, "").trim();
        var cost = totalRow ? num(totalRow[k]) : dataRows.reduce(function (s, r) { return s + num(r[k]); }, 0);
        var perMonth = dataRows.map(function (r) { return num(r[k]); });
        lines.push({ usageType: label, product: guessProduct(label), cost: cost, amount: 0, owner: null, month: null, perMonth: perMonth });
      });
      return { lines: lines, months: months, format: "Cost Explorer export", hasTags: false, hasAmount: false };
    }

    var iUT = find(["lineItem/UsageType", "line_item_usage_type", "usage type", "usagetype", "usage_type"]);
    var iCost = find(["lineItem/UnblendedCost", "line_item_unblended_cost", "lineItem/NetUnblendedCost", "line_item_net_unblended_cost", "unblendedcost", "unblended cost", "cost", "amount ($)", "cost ($)"]);
    var iAmt = find(["lineItem/UsageAmount", "line_item_usage_amount", "usage amount", "usageamount", "usage_amount", "usage quantity"]);
    var iProd = find(["lineItem/ProductCode", "line_item_product_code", "product/ProductName", "product_product_name", "service", "product", "product code"]);
    var iType = find(["lineItem/LineItemType", "line_item_line_item_type"]);
    var iDate = find(["lineItem/UsageStartDate", "line_item_usage_start_date", "bill/BillingPeriodStartDate", "bill_billing_period_start_date", "date", "usage date", "month"]);
    var iTagsJson = find(["resource_tags"]);
    var ownerCols = [];
    low.forEach(function (x, k) {
      if (/^resourcetags\/(user:)?(owner|team|cost-?cent(er|re)|project|application|app)$/.test(x)) ownerCols.push(k);
    });
    if (iUT < 0 || iCost < 0) {
      throw new Error("I couldn't find a usage type and a cost column. Use a Cost and Usage Report (CUR or CUR 2.0) CSV, or a Cost Explorer CSV grouped by Usage type.");
    }
    var monthsSet = {}, out = [], skip = /^(Tax|Credit|Refund|RIFee|SavingsPlanRecurringFee|SavingsPlanUpfrontFee|Fee|BundledDiscount)$/i;
    for (var r = 1; r < rows.length; r++) {
      var row = rows[r];
      if (!row || row.length < 2) continue;
      if (iType >= 0 && skip.test((row[iType] || "").trim())) continue;
      var cost = num(row[iCost]);
      if (!cost) continue;
      var month = null;
      if (iDate >= 0 && row[iDate]) { month = String(row[iDate]).slice(0, 7); monthsSet[month] = 1; }
      var owner = null;
      if (ownerCols.length) {
        owner = "";
        for (var o = 0; o < ownerCols.length; o++) { if ((row[ownerCols[o]] || "").trim()) { owner = row[ownerCols[o]].trim(); break; } }
      } else if (iTagsJson >= 0) {
        var raw = row[iTagsJson] || "";
        var m = raw.match(/"(?:user_)?(owner|team|cost_?cent(?:er|re)|project|application|app)"\s*:\s*"([^"]+)"/i);
        owner = m ? m[2] : "";
      }
      var ut = (row[iUT] || "").trim();
      out.push({ usageType: ut, product: iProd >= 0 ? (row[iProd] || "").trim() : guessProduct(ut), cost: cost, amount: iAmt >= 0 ? num(row[iAmt]) : 0, owner: owner, month: month });
    }
    var months = Math.max(1, Object.keys(monthsSet).length);
    var fmt = low.indexOf("line_item_usage_type") >= 0 ? "CUR 2.0" : low.indexOf("lineitem/usagetype") >= 0 ? "Cost and Usage Report" : "CSV";
    return { lines: out, months: months, format: fmt, hasTags: ownerCols.length > 0 || iTagsJson >= 0, hasAmount: iAmt >= 0 };
  }

  function guessProduct(ut) {
    var b = base(ut);
    if (/^EBS:|VolumeUsage|SnapshotUsage|BoxUsage|NatGateway|PublicIPv4|DataTransfer|ElasticIP|SpotUsage/.test(b)) return "Amazon EC2";
    if (/LoadBalancerUsage|LCUUsage/.test(b)) return "Elastic Load Balancing";
    if (/HostedZone|DNS-Queries/.test(b)) return "Amazon Route 53";
    if (/InstanceUsage|RDS:/.test(b)) return "Amazon RDS";
    return "";
  }

  // "EUW2-EBS:VolumeUsage.gp2" -> "EBS:VolumeUsage.gp2"
  function base(ut) { return String(ut || "").replace(/^[A-Z]{2,4}\d?-(?=[A-Za-z])/, ""); }
  function isCW(l) { return /cloudwatch/i.test(l.product); }

  /* ---------- Checks (billing lines only) ---------- */
  function analyse(data) {
    var M = data.months, L = data.lines;
    var total = L.reduce(function (s, l) { return s + l.cost; }, 0) / M;
    var sum = function (fn, field) { return L.reduce(function (s, l) { return fn(l) ? s + l[field || "cost"] : s; }, 0) / M; };
    var F = [];

    // 1. gp2 -> gp3 (aws-finops-platform: gp2_to_gp3, low-risk modify_volume)
    var gp2 = sum(function (l) { return /EBS:VolumeUsage\.gp2$/.test(base(l.usageType)); });
    if (gp2 >= 1) {
      F.push({ id: "gp2", kind: "safe", risk: "Low", title: "Move gp2 disks to gp3",
        lo: gp2 * 0.15, hi: gp2 * 0.2, evidence: "gp2 storage: " + money(gp2) + " a month",
        why: "gp3 costs about 20% less per GB than gp2 and gives 3,000 IOPS as standard. Very large or very busy disks may need a little extra gp3 IOPS, so the low end allows for that.",
        fix: "aws ec2 modify-volume --volume-id vol-XXXX --volume-type gp3\n# Terraform: type = \"gp3\"  (online change, no downtime)" });
    }

    // 2. Idle public IPv4 (unattached_eip, release_address)
    var ip = sum(function (l) { return /PublicIPv4:IdleAddress/.test(base(l.usageType)) || /ElasticIP:IdleAddress/.test(base(l.usageType)); });
    if (ip >= 0.5) {
      var ipCount = Math.round(ip / 3.65);
      F.push({ id: "ip", kind: "safe", risk: "Medium", title: "Release idle public IPs",
        lo: ip, hi: ip, evidence: money(ip) + " a month on idle addresses" + (ipCount ? " (about " + plural(ipCount, "IP") + " at $3.65 each)" : ""),
        why: "AWS charges for every public IPv4 address, and an address attached to nothing does no work. Check DNS records and allow-lists first, because a released address can't always be got back.",
        fix: "aws ec2 describe-addresses --query 'Addresses[?AssociationId==null]'\naws ec2 release-address --allocation-id eipalloc-XXXX" });
    }

    // 3. NAT Gateway data processing (nat_without_gateway_endpoint, upper bound)
    var natB = sum(function (l) { return /NatGateway-Bytes/.test(base(l.usageType)); });
    var natH = sum(function (l) { return /NatGateway-Hours/.test(base(l.usageType)); });
    var natHrs = sum(function (l) { return /NatGateway-Hours/.test(base(l.usageType)); }, "amount");
    if (natB >= 1) {
      F.push({ id: "nat", kind: "check", risk: "Low", title: "NAT Gateway data processing",
        lo: 0, hi: natB, evidence: "NAT data processing: " + money(natB) + " a month" + (natH ? ", plus " + money(natH) + " in NAT hours" : ""),
        why: "Every GB through a NAT Gateway is charged. Traffic to S3 and DynamoDB can go through free gateway endpoints instead. The saving shown is an upper bound: it depends on how much of this traffic is S3 or DynamoDB.",
        fix: "resource \"aws_vpc_endpoint\" \"s3\" {\n  vpc_id            = aws_vpc.main.id\n  service_name      = \"com.amazonaws.eu-west-2.s3\"\n  vpc_endpoint_type = \"Gateway\"\n  route_table_ids   = [aws_route_table.private.id]\n}" });
    }
    if (natH >= 1 && natB < 0.5) {
      F.push({ id: "natidle", kind: "check", risk: "Medium", title: "NAT Gateway with almost no traffic",
        lo: natH * 0.5, hi: natH, evidence: money(natH) + " a month in NAT hours, but almost no data through it",
        why: "A NAT Gateway costs money every hour it exists, even with no traffic. If nothing private needs the internet, it can go.",
        fix: "# Confirm zero BytesOutToDestination over 14 days in CloudWatch, then:\naws ec2 delete-nat-gateway --nat-gateway-id nat-XXXX" });
    }

    // 4. Snapshots (orphaned_snapshots: up to, needs inventory)
    var snap = sum(function (l) { return /EBS:SnapshotUsage/.test(base(l.usageType)); });
    var vols = sum(function (l) { return /EBS:VolumeUsage/.test(base(l.usageType)); });
    if (snap >= 10 && (snap > vols * 0.15 || snap >= 50)) {
      F.push({ id: "snap", kind: "check", risk: "Medium", title: "Snapshot storage to review",
        lo: snap * 0.1, hi: snap * 0.5, evidence: "Snapshots: " + money(snap) + " a month" + (vols ? " (" + Math.round(snap / vols * 100) + "% of your disk cost)" : ""),
        why: "Old snapshots whose disk is gone often stay forever. The platform only flags ones older than 30 days, not used by an AMI, not made by AWS Backup or DLM, and not tagged finops:keep. Snapshots are incremental, so savings are a range.",
        fix: "pip install aws-finops-platform   # see GitHub\nfinops scan --checks orphaned_snapshots   # read-only, writes a plan for a person to approve" });
    }

    // 5. CloudWatch Logs with no retention (agentic: cloudwatch_logs_retention)
    var cwStore = sum(function (l) { return isCW(l) && /TimedStorage-ByteHrs/.test(base(l.usageType)); });
    if (cwStore >= 5) {
      F.push({ id: "logs", kind: "check", risk: "Low", title: "Log storage with no expiry",
        lo: cwStore * 0.3, hi: cwStore * 0.8, evidence: "CloudWatch Logs storage: " + money(cwStore) + " a month",
        why: "Log groups keep data forever unless you set a retention period. Most teams only need 30 to 90 days in CloudWatch, with anything older in S3.",
        fix: "aws logs put-retention-policy --log-group-name /aws/lambda/XXXX --retention-in-days 30\n# Terraform: retention_in_days = 30" });
    }

    // 6. Load balancers (idle_load_balancers: report only)
    var lbHrs = sum(function (l) { return /LoadBalancerUsage/.test(base(l.usageType)); }, "amount");
    var lbCost = sum(function (l) { return /LoadBalancerUsage/.test(base(l.usageType)); });
    if (lbCost >= 15) {
      var lbN = data.hasAmount && lbHrs ? Math.round(lbHrs / 730) : 0;
      F.push({ id: "lb", kind: "check", risk: "Low", title: "Load balancers to check for zero traffic",
        lo: 0, hi: lbCost * 0.25, evidence: (lbN ? "About " + plural(lbN, "load balancer") + ", " : "") + money(lbCost) + " a month in load balancer hours",
        why: "Old test and demo load balancers often keep running with no requests. Each idle ALB is about $16 to $19 a month. The platform flags ones with zero requests over 14 days.",
        fix: "finops scan --checks idle_load_balancers   # zero RequestCount / NewFlowCount for 14 days" });
    }

    // 7. Mystery small lines (the $0.53 bill)
    var groups = {};
    L.forEach(function (l) {
      var k = (l.product || "Other") + " | " + base(l.usageType);
      groups[k] = (groups[k] || 0) + l.cost;
    });
    var small = Object.keys(groups).map(function (k) { return { k: k, c: groups[k] / M }; })
      .filter(function (g) { return g.c > 0.05 && g.c < 3; }).sort(function (a, b) { return b.c - a.c; });
    if (small.length) {
      var smallSum = small.reduce(function (s, g) { return s + g.c; }, 0);
      F.push({ id: "small", kind: "info", risk: "", title: "Small lines nobody owns",
        lo: 0, hi: 0, evidence: plural(small.length, "line") + " under $3 a month, " + money(smallSum) + " in total",
        list: small.slice(0, 8).map(function (g) { return g.k.replace(" | ", ": ") + " = " + money(g.c, 2); }),
        why: "Tiny lines are rarely about money. They are a sign of something nobody owns, like a forgotten hosted zone or a test key. Give each one an owner or delete it.",
        fix: "# Find the resource behind a line:\naws ce get-cost-and-usage --time-period Start=2026-11-01,End=2026-12-01 \\\n  --granularity MONTHLY --metrics UnblendedCost --group-by Type=DIMENSION,Key=USAGE_TYPE" });
    }

    // 8. Spend with no owner tag
    if (data.hasTags) {
      var untagged = sum(function (l) { return l.owner === ""; });
      var share = total ? untagged / total : 0;
      if (share > 0.1) {
        F.push({ id: "tags", kind: "info", risk: "", title: "Spend with no owner",
          lo: 0, hi: 0, evidence: Math.round(share * 100) + "% of spend (" + money(untagged) + " a month) has no owner or team tag",
          why: "You can't cut what nobody owns. An owner tag on every resource is the cheapest FinOps fix there is.",
          fix: "# Terraform provider default_tags:\nprovider \"aws\" {\n  default_tags { tags = { owner = \"team-name\" } }\n}" });
      }
    }

    // 9-14: more checks from billing lines only (no access to the account needed)
    var REGION = { USE1: "N. Virginia (us-east-1)", USE2: "Ohio (us-east-2)", USW1: "N. California (us-west-1)", USW2: "Oregon (us-west-2)",
      EUW1: "Ireland (eu-west-1)", EUW2: "London (eu-west-2)", EUW3: "Paris (eu-west-3)", EUC1: "Frankfurt (eu-central-1)", EUN1: "Stockholm (eu-north-1)",
      EUS1: "Milan (eu-south-1)", APS1: "Singapore (ap-southeast-1)", APS2: "Sydney (ap-southeast-2)", APS3: "Mumbai (ap-south-1)",
      APN1: "Tokyo (ap-northeast-1)", APN2: "Seoul (ap-northeast-2)", APN3: "Osaka (ap-northeast-3)", CAN1: "Canada (ca-central-1)", SAE1: "Sao Paulo (sa-east-1)" };
    var regionOf = function (ut) { var m = String(ut || "").match(/^([A-Z]{2,4}\d?)-(?=[A-Za-z])/); return m ? m[1] : "USE1"; };
    var rname = function (r) { return REGION[r] || r; };
    var byRegion = function (re) {
      var out = {};
      L.forEach(function (l) { if (re.test(base(l.usageType))) { var r = regionOf(l.usageType); out[r] = (out[r] || 0) + l.cost / M; } });
      return out;
    };
    var diskR = byRegion(/EBS:VolumeUsage/), boxR = byRegion(/BoxUsage|SpotUsage|DedicatedUsage|HostUsage/);

    // 9. Disks in regions where (almost) no servers ran: disks of stopped or deleted servers
    var lonely = Object.keys(diskR).filter(function (r) { return diskR[r] >= 0.5 && (boxR[r] || 0) < diskR[r] * 0.25; });
    if (lonely.length) {
      var lonelyCost = lonely.reduce(function (t, r) { return t + diskR[r]; }, 0);
      F.push({ id: "lonelydisk", kind: "check", risk: "Medium", title: "Disks where no servers are running",
        lo: lonelyCost * 0.5, hi: lonelyCost, evidence: money(lonelyCost) + " a month of disk storage in " + plural(lonely.length, "region") + " with almost no server hours",
        list: lonely.map(function (r) { return rname(r) + ": disks " + money(diskR[r], 2) + ", servers " + money(boxR[r] || 0, 2); }),
        why: "Disks are billed even when their server is stopped, and they stay after a server is deleted unless they were set to delete with it. A region with disk cost but no server cost usually means stopped servers or leftover disks.",
        fix: "aws ec2 describe-instances --region REGION --filters Name=instance-state-name,Values=stopped\naws ec2 describe-volumes --region REGION --filters Name=status,Values=available\n# Snapshot what you need (tag it finops:keep=true), then terminate or delete" });
    }

    // 10. Public IPs in use: AWS bills every public IPv4 address, attached or not
    var ipUse = sum(function (l) { return /PublicIPv4:InUseAddress/.test(base(l.usageType)); });
    if (ipUse >= 3) {
      F.push({ id: "ipuse", kind: "info", risk: "", title: "Public IPs in use cost money too",
        lo: 0, hi: 0, evidence: money(ipUse) + " a month on public IPv4 addresses that are attached (about " + plural(Math.max(1, Math.round(ipUse / 3.65)), "address") + ")",
        why: "Since February 2024 AWS charges $0.005 an hour for every public IPv4 address. Servers that don't need to be reached from the internet can sit in a private subnet, and an IP on a stopped server is billed as idle.",
        fix: "aws ec2 describe-addresses --query 'Addresses[].[PublicIp,InstanceId]'\n# Terraform: associate_public_ip_address = false for private servers" });
    }

    // 11. Big servers: often test or batch jobs left running
    var big = {};
    L.forEach(function (l) {
      var m = base(l.usageType).match(/BoxUsage:([a-z0-9-]+\.(\d*)xlarge)/);
      if (m && (m[2] === "" ? 1 : +m[2]) >= 2) { var k = rname(regionOf(l.usageType)) + ": " + m[1]; big[k] = (big[k] || 0) + l.cost / M; }
    });
    var bigKeys = Object.keys(big).filter(function (k) { return big[k] >= 5; }).sort(function (a, b) { return big[b] - big[a]; });
    var bigSum = bigKeys.reduce(function (t, k) { return t + big[k]; }, 0);
    if (bigSum >= 20) {
      F.push({ id: "big", kind: "info", risk: "", title: "Large servers to check",
        lo: 0, hi: 0, evidence: money(bigSum) + " a month on servers of 2xlarge or bigger",
        list: bigKeys.slice(0, 8).map(function (k) { return k + " = " + money(big[k], 2); }),
        why: "Large servers are fine for real work, but test, build and batch jobs are often left on. If they run on and off, Spot can cost up to 90% less (AWS's figure) and a schedule stops them out of hours. If they run all the time, a Savings Plan cuts the rate.",
        fix: "# What is running now, by size:\naws ec2 describe-instances --filters Name=instance-state-name,Values=running \\\n  --query 'Reservations[].Instances[].[InstanceId,InstanceType,LaunchTime,Tags[?Key==`Name`]|[0].Value]'" });
    }

    // 12. Spend spread across regions
    var ec2R = byRegion(/BoxUsage|EBS:|PublicIPv4|NatGateway|SpotUsage/);
    var rKeys = Object.keys(ec2R).sort(function (a, b) { return ec2R[b] - ec2R[a]; });
    var rTot = rKeys.reduce(function (t, r) { return t + ec2R[r]; }, 0);
    if (rKeys.length >= 2 && rTot >= 20) {
      F.push({ id: "regions", kind: "info", risk: "", title: "Spend in " + rKeys.length + " regions",
        lo: 0, hi: 0, evidence: "Biggest: " + rname(rKeys[0]) + " with " + Math.round(ec2R[rKeys[0]] / rTot * 100) + "% of server, disk and IP spend",
        list: rKeys.slice(0, 8).map(function (r) { return rname(r) + " = " + money(ec2R[r], 2); }),
        why: "Resources in regions your team doesn't normally use are easy to forget, and the console only shows one region at a time. Check that each region is meant to be used.",
        fix: "for r in $(aws ec2 describe-regions --query 'Regions[].RegionName' --output text); do\n  echo $r; aws ec2 describe-instances --region $r --query 'length(Reservations)'\ndone" });
    }

    // 13. Older server generations
    var oldGen = sum(function (l) { return /BoxUsage:(t2|m4|m3|c4|c3|r4|r3|i3)\./.test(base(l.usageType)); });
    if (oldGen >= 10) {
      F.push({ id: "oldgen", kind: "info", risk: "", title: "Older server types",
        lo: 0, hi: 0, evidence: money(oldGen) + " a month on older types (t2, m4, c4, r4 and similar)",
        why: "Newer types (for example t3, m6i, c7i, or Graviton t4g, m7g) usually cost the same or less for more speed. Test first, as some older software needs changes for Graviton.",
        fix: "# Terraform: instance_type = \"t3.medium\"   # was t2.medium\n# Change during a maintenance window: stop, change type, start" });
    }

    // 14. Steady compute with no Savings Plan or Reserved Instance lines
    var commit = sum(function (l) { return /SavingsPlan|HeavyUsage|Reserved/i.test(l.usageType); });
    var compute = sum(function (l) { return /BoxUsage|Fargate|Lambda-GB-Second/.test(base(l.usageType)); });
    if (compute >= 500 && commit === 0) {
      F.push({ id: "sp", kind: "info", risk: "", title: "No Savings Plan on steady compute",
        lo: 0, hi: 0, evidence: money(compute) + " a month of on-demand compute and no Savings Plan or Reserved Instance lines",
        why: "If part of this runs all the time, a Compute Savings Plan lowers the rate (AWS quotes up to 66% for Compute Savings Plans). Only commit to the part that is steady. AWS can recommend an amount from your own usage.",
        fix: "aws ce get-savings-plans-purchase-recommendation --savings-plans-type COMPUTE_SP \\\n  --term-in-years ONE_YEAR --payment-option NO_UPFRONT --lookback-period-in-days THIRTY_DAYS" });
    }

    // Top services
    var svc = {};
    var nice = function (p) {
      var map = { AmazonEC2: "Amazon EC2", AmazonCloudWatch: "Amazon CloudWatch", AmazonS3: "Amazon S3", AmazonRDS: "Amazon RDS", AWSELB: "Elastic Load Balancing", AmazonRoute53: "Amazon Route 53", AmazonVPC: "Amazon VPC", awskms: "AWS KMS", AmazonSageMaker: "Amazon SageMaker", AmazonECR: "Amazon ECR", AmazonEKS: "Amazon EKS", AWSLambda: "AWS Lambda", AmazonDynamoDB: "Amazon DynamoDB", AmazonCloudFront: "Amazon CloudFront" };
      return map[p] || p || "Other";
    };
    L.forEach(function (l) { var k = nice(l.product); svc[k] = (svc[k] || 0) + l.cost / M; });
    var top = Object.keys(svc).map(function (k) { return { name: k, cost: svc[k] }; }).sort(function (a, b) { return b.cost - a.cost; }).slice(0, 8);

    var safe = F.filter(function (f) { return f.kind === "safe"; });
    var checks = F.filter(function (f) { return f.kind === "check"; });
    var safeLo = safe.reduce(function (s, f) { return s + f.lo; }, 0), safeHi = safe.reduce(function (s, f) { return s + f.hi; }, 0);
    var chkLo = checks.reduce(function (s, f) { return s + f.lo; }, 0), chkHi = checks.reduce(function (s, f) { return s + f.hi; }, 0);
    var share2 = total ? (safeHi + (chkLo + chkHi) / 2) / total : 0;
    var grade = share2 < 0.03 ? "A" : share2 < 0.07 ? "B" : share2 < 0.12 ? "C" : share2 < 0.2 ? "D" : "F";
    return { total: total, months: M, findings: F, top: top, safeLo: safeLo, safeHi: safeHi, chkLo: chkLo, chkHi: chkHi, grade: grade, share: share2, format: data.format };
  }

  /* ---------- Samples (synthetic, clearly labelled) ---------- */
  function sampleLines(spec) {
    return spec.map(function (s) { return { usageType: s[1], product: s[0], cost: s[2], amount: s[3] || 0, owner: s[4] === undefined ? null : s[4], month: "2026-11" }; });
  }
  var SAMPLES = {
    saas: { name: "SaaS start-up, about $9k a month", hasTags: true, lines: sampleLines([
      ["Amazon EC2", "EUW2-BoxUsage:m6i.xlarge", 3150, 15330, "platform"],
      ["Amazon EC2", "EUW2-BoxUsage:t3.large", 1040, 13140, ""],
      ["Amazon EC2", "EUW2-EBS:VolumeUsage.gp2", 905, 7800, ""],
      ["Amazon EC2", "EUW2-EBS:VolumeUsage.gp3", 120, 1290, "platform"],
      ["Amazon EC2", "EUW2-EBS:SnapshotUsage", 410, 7450, ""],
      ["Amazon EC2", "EUW2-NatGateway-Hours", 73, 1460, "platform"],
      ["Amazon EC2", "EUW2-NatGateway-Bytes", 640, 12800, "platform"],
      ["Amazon EC2", "EUW2-PublicIPv4:IdleAddress", 25.55, 5110, ""],
      ["Amazon EC2", "EUW2-PublicIPv4:InUseAddress", 18.25, 3650, "platform"],
      ["Elastic Load Balancing", "EUW2-LoadBalancerUsage", 77.25, 2920, ""],
      ["Elastic Load Balancing", "EUW2-LCUUsage", 64, 7900, "platform"],
      ["Amazon RDS", "EUW2-InstanceUsage:db.r6g.large", 1480, 1460, "platform"],
      ["Amazon S3", "EUW2-TimedStorage-ByteHrs", 380, 16500, "platform"],
      ["Amazon CloudWatch", "EUW2-TimedStorage-ByteHrs", 275, 9160, ""],
      ["Amazon CloudWatch", "EUW2-DataProcessing-Bytes", 190, 330, "platform"],
      ["Amazon EC2", "EUW2-DataTransfer-Out-Bytes", 260, 2900, "platform"],
      ["Amazon Route 53", "HostedZone", 1.5, 3, ""],
      ["AWS Key Management Service", "EUW2-KMS-Keys", 2, 2, ""],
      ["AWS Secrets Manager", "EUW2-AWSSecretsManager-Secrets", 0.4, 1, ""],
      ["Amazon Route 53", "DNS-Queries", 0.53, 1300000, ""]
    ]) },
    ai: { name: "AI scale-up, about $40k a month", hasTags: true, lines: sampleLines([
      ["Amazon SageMaker", "EUW2-Hosting:ml.g5.2xlarge", 9800, 6400, "ml"],
      ["Amazon Bedrock", "EUW2-Claude-InputTokens", 7400, 0, "ml"],
      ["Amazon EC2", "EUW2-BoxUsage:g5.4xlarge", 6300, 4800, ""],
      ["Amazon EC2", "EUW2-BoxUsage:c7g.2xlarge", 3900, 13140, "platform"],
      ["Amazon EC2", "EUW2-EBS:VolumeUsage.gp2", 3350, 28900, ""],
      ["Amazon EC2", "EUW2-EBS:SnapshotUsage", 1520, 30400, ""],
      ["Amazon EC2", "EUW2-NatGateway-Hours", 110, 2190, "platform"],
      ["Amazon EC2", "EUW2-NatGateway-Bytes", 4100, 82000, "platform"],
      ["Amazon EC2", "EUW2-PublicIPv4:IdleAddress", 54.75, 10950, ""],
      ["Elastic Load Balancing", "EUW2-LoadBalancerUsage", 154.5, 5840, ""],
      ["Amazon S3", "EUW2-TimedStorage-ByteHrs", 1250, 54000, "ml"],
      ["Amazon CloudWatch", "EUW2-TimedStorage-ByteHrs", 1380, 46000, ""],
      ["Amazon CloudWatch", "EUW2-DataProcessing-Bytes", 640, 1110, "platform"],
      ["Amazon Route 53", "HostedZone", 2.5, 5, ""],
      ["Amazon ECR", "EUW2-TimedStorage-ByteHrs", 0.9, 9, ""]
    ]) },
    tidy: { name: "Well-run team, about $3k a month", hasTags: true, lines: sampleLines([
      ["Amazon EC2", "EUW2-BoxUsage:t4g.large", 1210, 21900, "web"],
      ["Amazon EC2", "EUW2-EBS:VolumeUsage.gp3", 160, 1720, "web"],
      ["Amazon EC2", "EUW2-EBS:SnapshotUsage", 22, 400, "web"],
      ["Amazon RDS", "EUW2-InstanceUsage:db.t4g.medium", 640, 1460, "web"],
      ["Amazon S3", "EUW2-TimedStorage-ByteHrs", 210, 9100, "web"],
      ["Elastic Load Balancing", "EUW2-LoadBalancerUsage", 19.3, 730, "web"],
      ["Amazon CloudWatch", "EUW2-TimedStorage-ByteHrs", 4, 130, "web"],
      ["Amazon EC2", "EUW2-DataTransfer-Out-Bytes", 95, 1050, "web"],
      ["Amazon CloudFront", "EU-DataTransfer-Out-Bytes", 120, 1400, "web"],
      ["Amazon Route 53", "HostedZone", 0.5, 1, "web"]
    ]) }
  };

  function sampleCSV() {
    var head = "line_item_usage_start_date,line_item_product_code,line_item_usage_type,line_item_usage_amount,line_item_unblended_cost,resource_tags";
    var body = SAMPLES.saas.lines.map(function (l) {
      var tags = l.owner ? '"{""user_owner"":""' + l.owner + '""}"' : '"{}"';
      return ["2026-11-01T00:00:00Z", '"' + l.product + '"', l.usageType, l.amount, l.cost.toFixed(2), tags].join(",");
    });
    return [head].concat(body).join("\n");
  }

  /* ---------- Rendering ---------- */
  var state = null;
  var kindLabel = { safe: "Safe action", check: "Needs a quick check", info: "Good to know" };

  function render(res, label) {
    state = { res: res, label: label };
    var out = $("#au-results");
    var savingTxt = res.safeHi + res.chkHi > 0
      ? money(res.safeLo + res.chkLo, 0) + " to " + money(res.safeHi + res.chkHi, 0)
      : "$0";
    var html = '<div class="wrap">';
    html += '<div class="au-summary glass">'
      + '<div class="au-grade g-' + res.grade + '" aria-label="Grade ' + res.grade + '">' + res.grade + "</div>"
      + '<div class="au-sum-text"><p class="au-kicker">' + esc(label) + "</p>"
      + "<h2>About " + money(res.total, 0) + " a month. Possible saving: " + savingTxt + " a month.</h2>"
      + "<p>" + (res.safeHi > 0 ? money(res.safeHi, 0) + " of that is from safe actions you can do this week. " : "")
      + (res.chkHi > 0 ? "The rest needs a quick check first. " : "")
      + "Read from a " + esc(res.format) + (res.months > 1 ? " covering " + res.months + " months (shown per month)" : "") + ".</p></div></div>";

    html += '<div class="au-grid">';
    html += '<div class="au-findings">';
    if (!res.findings.length) html += '<article class="glass au-card"><h3>No waste found in the bill lines</h3><p>Nice. Bill lines alone can\'t see everything, like idle databases or oversized instances. A full scan needs read-only access.</p></article>';
    res.findings.forEach(function (f, n) {
      html += '<article class="glass au-card k-' + f.kind + '">'
        + '<div class="au-card-head"><span class="au-tag t-' + f.kind + '">' + kindLabel[f.kind] + (f.risk ? " · " + f.risk + " risk" : "") + "</span>"
        + (f.hi > 0 ? '<span class="au-save">' + (f.lo === f.hi ? money(f.hi) : (f.lo > 0 ? money(f.lo) + " to " : "up to ") + money(f.hi)) + "/mo</span>" : "")
        + "</div><h3>" + esc(f.title) + "</h3>"
        + '<p class="au-evidence">' + esc(f.evidence) + "</p>"
        + (f.list ? '<ul class="au-list">' + f.list.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>" : "")
        + "<p>" + esc(f.why) + "</p>"
        + '<details><summary>Show the fix</summary><pre><code>' + esc(f.fix) + "</code></pre></details>"
        + "</article>";
    });
    html += "</div>";

    html += '<aside class="au-side">';
    html += '<div class="glass au-panel"><h3>Where the money goes</h3>';
    var max = res.top.length ? res.top[0].cost : 1;
    res.top.forEach(function (t) {
      html += '<div class="au-bar"><span class="au-bar-name">' + esc(t.name) + '</span><span class="au-bar-val">' + money(t.cost) + '</span><span class="au-bar-track"><i style="width:' + Math.max(2, t.cost / max * 100).toFixed(1) + '%"></i></span></div>';
    });
    html += "</div>";

    var plan = res.findings.filter(function (f) { return f.kind === "safe"; });
    html += '<div class="glass au-panel"><h3>Your change plan</h3><p class="au-small">Like the platform: nothing changes until a named person approves the exact plan.</p>';
    if (plan.length) {
      html += "<ol>" + plan.map(function (f) { return "<li>" + esc(f.title) + " <b>(" + f.risk + " risk)</b></li>"; }).join("") + "</ol>";
    } else html += "<p class=\"au-small\">No safe actions found in the bill lines.</p>";
    html += '<div class="au-actions"><button class="btn btn-ghost" type="button" id="au-copy">Copy the plan</button>'
      + '<button class="btn btn-ghost" type="button" id="au-card">Download report card</button>'
      + '<button class="btn btn-ghost" type="button" id="au-share">Copy LinkedIn post</button></div><p class="au-small" id="au-msg" role="status"></p></div>';

    html += '<div class="glass au-panel au-cta"><h3>Want the full autopsy?</h3><p>The bill shows what you pay for, not what\'s idle. The Cloud Waste Audit adds read-only checks for idle databases, oversized instances and orphaned disks. It is £495 for the first 3 founding clients (£995 standard), with the report in 5 working days. If it finds less than 3× the fee in yearly savings, you don\'t pay (bills of £3k a month or more).</p>'
      + '<div class="au-cta-actions"><a class="btn btn-primary" href="index.html?need=review#contact">Book a free 20-min review</a>'
      + '<a class="btn btn-ghost" href="index.html?need=audit#contact">Claim a £495 founding spot</a></div>'
      + '<a class="au-link" href="https://www.linkedin.com/newsletters/cloud-bill-autopsy-7541552489674760192/" target="_blank" rel="noopener">Or get one bill trap a week in the newsletter</a></div>';
    if (ASK_URL) {
      html += '<div class="glass au-panel au-ask" id="au-ask"><h3>Ask about this bill</h3>'
        + '<p class="au-small">AI answers from your findings only. Your file never leaves your browser.</p>'
        + '<div class="au-ask-chips">'
        + ['What should I fix first?', 'Which fix is safest?', 'Explain this to my CFO'].map(function (q) { return '<button type="button" class="au-chip">' + esc(q) + "</button>"; }).join("")
        + '</div><form id="au-ask-form"><input id="au-ask-q" maxlength="400" autocomplete="off" placeholder="Ask a question about your bill" aria-label="Your question">'
        + '<button class="btn btn-primary" type="submit">Ask</button></form><div id="au-ask-out" aria-live="polite"></div></div>';
    }
    html += "</aside></div></div>";
    out.innerHTML = html;
    out.hidden = false;
    var next = $("#au-next");
    if (next) next.hidden = false;
    out.scrollIntoView({ behavior: "smooth", block: "start" });
    $("#au-copy").addEventListener("click", copyPlan);
    $("#au-card").addEventListener("click", downloadCard);
    $("#au-share").addEventListener("click", copyShare);
    if (ASK_URL) wireAsk(res);
  }

  /* ---------- Ask about this bill (off unless the page sets hl-ask-url) ---------- */
  var ASK_URL = (function () { var m = document.querySelector('meta[name="hl-ask-url"]'); return m && /^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)[:\/])/.test(m.content) ? m.content : ""; })();

  function askSummary(res) {
    // Only the findings summary is sent. No bill lines, no account ids, no resource names.
    return {
      total: Math.round(res.total * 100) / 100, grade: res.grade,
      saving_lo: Math.round((res.safeLo + res.chkLo) * 100) / 100, saving_hi: Math.round((res.safeHi + res.chkHi) * 100) / 100,
      findings: res.findings.slice(0, 20).map(function (f) { return { kind: f.kind, title: f.title, evidence: f.evidence, lo: Math.round(f.lo * 100) / 100, hi: Math.round(f.hi * 100) / 100 }; }),
      top: res.top.slice(0, 10).map(function (t) { return { name: t.name, cost: Math.round(t.cost * 100) / 100 }; })
    };
  }

  function wireAsk(res) {
    var form = $("#au-ask-form"), input = $("#au-ask-q"), out = $("#au-ask-out"), busy = false;
    function ask(q) {
      if (busy || q.trim().length < 3) return;
      busy = true;
      out.innerHTML = '<p class="au-small">Thinking...</p>';
      fetch(ASK_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: q.trim(), summary: askSummary(res) }) })
        .then(function (r) { return r.json().then(function (b) { return { s: r.status, b: b }; }); })
        .then(function (x) {
          var b = x.b, html;
          if (x.s === 429) html = "<p>You have used today's 10 free questions. Come back tomorrow, or book a call.</p>";
          else if (b.answer) {
            html = '<div class="au-ask-a"><p class="au-small">Q: ' + esc(q) + "</p><p>" + esc(b.answer) + "</p>"
              + (b.used_findings && b.used_findings.length ? '<p class="au-small">From findings: ' + esc(b.used_findings.map(function (id) { var f = res.findings[+id.slice(1) - 1]; return f ? f.title : id; }).join(", ")) + "</p>" : "")
              + (b.checked ? '<p class="au-small">Every number checked against your findings.</p>' : '<p class="au-small"><a href="index.html?need=review#contact">Book a 20-min call</a></p>')
              + "</div>";
          } else html = "<p>Ask is not available right now. Your findings above are still complete.</p>";
          out.innerHTML = html;
        }, function () { out.innerHTML = "<p>Couldn't reach Ask. Your findings above are still complete.</p>"; })
        .then(function () { busy = false; });
    }
    form.addEventListener("submit", function (e) { e.preventDefault(); ask(input.value); });
    Array.prototype.forEach.call(document.querySelectorAll(".au-chip"), function (c) { c.addEventListener("click", function () { input.value = c.textContent; ask(c.textContent); }); });
  }

  function say(t) { var m = $("#au-msg"); if (m) m.textContent = t; }
  function copyText(t, ok) {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { say(ok); }, function () { say("Couldn't copy. Select and copy by hand."); });
    else say("Copy isn't supported in this browser.");
  }
  function copyPlan() {
    var r = state.res, lines = ["Cloud bill autopsy (humanlayer.uk/autopsy.html)", "Monthly bill: " + money(r.total, 0) + "  Grade: " + r.grade, ""];
    r.findings.forEach(function (f) {
      lines.push("- [" + kindLabel[f.kind] + (f.risk ? ", " + f.risk + " risk" : "") + "] " + f.title + (f.hi > 0 ? " (" + (f.lo === f.hi ? money(f.hi) : (f.lo > 0 ? money(f.lo) + "-" : "up to ") + money(f.hi)) + "/mo)" : ""));
      lines.push("  Evidence: " + f.evidence);
    });
    lines.push("", "Approve before apply. Nothing changes without a named person signing off.");
    copyText(lines.join("\n"), "Plan copied. Paste it into Slack or a ticket.");
  }
  function copyShare() {
    var r = state.res;
    var t = "I ran my AWS bill through a free bill autopsy.\n\nGrade: " + r.grade + ".\nPossible saving: up to " + money(r.safeHi + r.chkHi, 0) + " a month.\n\nIt runs in the browser, so the file never leaves your laptop.\n\nWhat grade does yours get? humanlayer.uk/autopsy.html";
    copyText(t, "Post copied. Paste it into LinkedIn and edit it to sound like you.");
  }
  function downloadCard() {
    var r = state.res, c = document.createElement("canvas"), W = 1200, H = 630;
    c.width = W; c.height = H;
    var g = c.getContext("2d");
    var bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, "#050914"); bg.addColorStop(1, "#0F1C3F");
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.strokeStyle = "rgba(56,189,248,0.35)"; g.lineWidth = 2; g.strokeRect(30, 30, W - 60, H - 60);
    g.fillStyle = "#38BDF8"; g.font = "600 26px Sora, sans-serif"; g.fillText("CLOUD BILL AUTOPSY", 70, 100);
    var col = { A: "#34D399", B: "#86EFAC", C: "#FBBF24", D: "#FB923C", F: "#F87171" }[r.grade];
    g.fillStyle = col; g.font = "700 240px Sora, sans-serif"; g.fillText(r.grade, 70, 380);
    g.fillStyle = "#F8FAFC"; g.font = "700 46px Sora, sans-serif";
    g.fillText("Bill: " + money(r.total, 0) + " a month", 330, 200);
    g.fillStyle = "#CBD5E1"; g.font = "500 36px 'Source Sans 3', sans-serif";
    g.fillText("Possible saving: up to " + money(r.safeHi + r.chkHi, 0) + "/mo", 330, 260);
    g.font = "500 30px 'Source Sans 3', sans-serif";
    r.findings.filter(function (f) { return f.hi > 0; }).slice(0, 3).forEach(function (f, i) {
      g.fillStyle = "#94A3B8"; g.fillText("• " + f.title, 330, 330 + i * 46);
    });
    g.fillStyle = "#38BDF8"; g.font = "600 28px 'IBM Plex Mono', monospace"; g.fillText("humanlayer.uk/autopsy.html", 70, 560);
    g.fillStyle = "#64748B"; g.font = "500 22px 'Source Sans 3', sans-serif"; g.fillText("Runs in your browser. Your bill never leaves your laptop.", 600, 560);
    var a = document.createElement("a"); a.download = "bill-autopsy-grade-" + r.grade + ".png"; a.href = c.toDataURL("image/png"); a.click();
    say("Report card downloaded.");
  }

  /* ---------- Wiring ---------- */
  function runData(data, label) {
    var err = $("#au-error"); err.hidden = true;
    try {
      if (!data.lines.length) throw new Error("No cost lines found in the file.");
      render(analyse(data), label);
    } catch (e) { err.textContent = e.message; err.hidden = false; }
  }

  function readFile(file) {
    var err = $("#au-error"); err.hidden = true;
    if (!file) return;
    if (/\.parquet$/i.test(file.name)) { err.textContent = "Parquet isn't supported. Export the report as CSV, or use a Cost Explorer CSV."; err.hidden = false; return; }
    if (file.size > 300 * 1024 * 1024) { err.textContent = "That file is over 300 MB. Try one month, or a Cost Explorer CSV grouped by Usage type."; err.hidden = false; return; }
    $("#au-status").textContent = "Reading " + file.name + " in your browser...";
    var p;
    if (/\.gz$/i.test(file.name)) {
      if (typeof DecompressionStream === "undefined") { err.textContent = "This browser can't unzip .gz files. Unzip it first."; err.hidden = false; return; }
      p = new Response(file.stream().pipeThrough(new DecompressionStream("gzip"))).text();
    } else p = file.text();
    p.then(function (text) {
      $("#au-status").textContent = "";
      try { runData(normalise(parseCSV(text)), "Your bill: " + file.name); }
      catch (e) { err.textContent = e.message; err.hidden = false; }
    }, function () { $("#au-status").textContent = ""; err.textContent = "Couldn't read that file."; err.hidden = false; });
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (!$("#au-drop")) return; // engine only on other pages (e.g. the homepage preview)
    document.querySelectorAll("[data-sample]").forEach(function (b) {
      b.addEventListener("click", function () {
        var s = SAMPLES[b.getAttribute("data-sample")];
        runData({ lines: s.lines, months: 1, format: "sample bill (made-up data)", hasTags: s.hasTags, hasAmount: true }, "Sample: " + s.name);
      });
    });
    var input = $("#au-file"), drop = $("#au-drop");
    input.addEventListener("change", function () { readFile(input.files[0]); });
    ["dragenter", "dragover"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("over"); }); });
    ["dragleave", "drop"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove("over"); }); });
    drop.addEventListener("drop", function (e) { if (e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]); });
    $("#au-sample-csv").addEventListener("click", function () {
      var a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([sampleCSV()], { type: "text/csv" }));
      a.download = "sample-cur2-bill.csv"; a.click();
    });
    // homepage links here as autopsy.html#sample=saas
    var m = /sample=(saas|ai|tidy)/.exec(location.hash);
    var btn = m && document.querySelector('[data-sample="' + m[1] + '"]');
    if (btn) btn.click();
  });

  // exposed for tests
  window.BillAutopsy = { parseCSV: parseCSV, normalise: normalise, analyse: analyse, SAMPLES: SAMPLES, sampleCSV: sampleCSV };
})();
