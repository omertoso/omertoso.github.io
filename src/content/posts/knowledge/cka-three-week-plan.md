---
title: "CKA 三周备考计划与 kubectl 命令清单"
published: 2026-12-15
updated: 2026-12-15
description: "CKA 三周备考安排：学习循环、20 天节奏、kubectl 高频命令与排错练习，并提醒以官方考纲为准。"
image: ""
tags: ["Kubernetes", "CKA", "kubectl", "学习计划"]
category: "DevOps 与云原生"
draft: false
lang: "zh_CN"
---

CKA（Certified Kubernetes Administrator）是一项偏重实际操作的 Kubernetes 认证。下面是一份三周、约 65 小时的备考安排和配套的 kubectl 练习清单。它是一份学习计划，不是考试承诺：考试范围、题型、时长、允许使用的资料与 Kubernetes 版本，应以官方考纲和考试说明为准，备考开始时建议核对最新版本。

## 学习循环：每个概念都走一遍完整动作

先重复命令建立初步熟悉，再在自建环境中练习；实验题可以单独写操作文档。学每个概念时，可以按下面的循环走：

1. 选一个概念，例如 Deployment。
2. 立刻搭建相关环境：创建 Deployment，暴露 Service。
3. 制造故障：改错镜像、删错资源。仅在自己的练习集群中进行。
4. 调试修复：用 `kubectl describe`、`kubectl logs`、`kubectl edit` 等命令定位问题。
5. 当场记录错误和修复过程，不要等到最后补。
6. 做该主题的 1–2 道练习或真题验证。
7. 进入下一个概念。

## 三周（20 天）安排

第一周约 20 小时，第二周约 25 小时，第三周约 20 小时。下面的天数和时长是一种参考节奏，可以按已有基础调整。

### 第 1 周（约 20 小时）：基础突击

- Day 1–2：环境搭建、kubectl 快速上手、imperative 命令。
- Day 3：Pod / Deployment / ReplicaSet 生命周期。
- Day 4：Service / Ingress / NetworkPolicy。
- Day 5：PV / PVC / StorageClass 与 ConfigMap / Secret。
- Day 6：调度（Taints / Affinity）与 RBAC。
- Day 7：命令强化，第一次模拟。

### 第 2 周（约 25 小时）：排错与架构

- Day 8–9：Pod 排错、Node NotReady 排错。
- Day 10：etcd 备份与恢复。这是常见考点，建议反复练到能独立完成。
- Day 11：集群升级与证书管理。
- Day 12：网络排错与 DNS 排错。
- Day 13：控制平面恢复与 static Pod。
- Day 14：模拟考试 #1（如 Killer.sh）。

### 第 3 周（约 20 小时）：冲刺

- Day 15–16：根据模拟考试结果补弱项。
- Day 17：终端速度训练，包括 alias、vim、常用 YAML 写法。
- Day 18：模拟考试 #2。
- Day 19：两遍做题策略演练，例如第一遍先做有把握的题并标记，第二遍回头处理标记题。
- Day 20：考前清单与心态调整。

## 练习环境

准备一个可以反复搭建、销毁的 Kubernetes 集群。常见工具如下：

| 工具 | 用途 |
| --- | --- |
| `kubectl` | 日常操作集群：创建 Pod、查看节点、排错 |
| `kubeadm` | 初始化控制平面、加入节点，用来练习搭建和升级集群 |
| Minikube / kind | 本地轻量集群，适合快速创建和销毁 |
| OrbStack | macOS 上可用的容器与 Kubernetes 环境 |

搭建 kind 或 kubeadm 集群时，可能需要根据所在网络环境配置镜像加速。开始之前，建议先确认所选工具的官方文档和集群版本。

## kubectl 核心命令

### 1. 先创建练习 namespace

```bash
kubectl create namespace cka-lab
kubectl config set-context --current --namespace=cka-lab
```

第一条命令划出一个名为 `cka-lab` 的隔离区域，后续的 Pod、Service、Deployment 等资源都放在这里，避免和其他练习互相干扰。第二条把当前上下文的默认 namespace 切到 `cka-lab`，之后命令就不必反复带 `-n`。

### 2. 命令与练习重点

| 命令 | 用途 | 练习重点 |
| --- | --- | --- |
| `get` | 查看资源 | `-o wide/yaml/json`、`--all-namespaces`、字段与标签过滤 |
| `describe` | 查看详情与排错 | Events、Conditions、Annotations |
| `logs` | 查看容器日志 | `-f`、`--previous`、多容器、`--tail` |
| `exec` | 进入容器 | `-it`、`-- bash/sh`、多容器指定 |
| `apply` | 声明式管理 | `-f`、`--dry-run`、`--save-config` |
| `delete` | 删除资源 | `-f`、`--force`、`--grace-period`、标签选择 |
| `rollout` | 滚动更新 | `status`、`history`、`undo`、`restart` |

### 3. kubectl get

```bash
kubectl get pods
kubectl get nodes
kubectl get services
kubectl get pods -o wide
kubectl get pods -o yaml
kubectl get pods -o json
kubectl get pods --all-namespaces
kubectl get pods -l app=nginx
kubectl get pods --field-selector status.phase=Running
# 查看所有 namespace 中非 Running 状态的 Pod
kubectl get pods --all-namespaces --field-selector 'status.phase!=Running'
```

`-o wide` 会显示节点和 IP 等额外信息；`-l` 按标签过滤，`--field-selector` 按字段过滤。后两行是常用的查询练习。

### 4. kubectl describe

```bash
kubectl describe pod <pod-name>
kubectl describe node <node-name>
kubectl describe pods -l app=nginx
kubectl describe svc my-service
kubectl describe nodes
# 排查 CrashLoopBackOff：查看 State 与 Last State
kubectl describe pod <pod-name> | grep -A5 "State:" | grep -A3 "Last State"
```

重点看 Events、Conditions 和容器状态；退出码（Exit Code）和 Message 通常会给出排错方向。

### 5. kubectl logs

```bash
kubectl logs <pod-name>
kubectl logs -f <pod-name>
kubectl logs --previous <pod-name>
kubectl logs <pod-name> -c <container>
kubectl logs <pod-name> --tail=100
kubectl logs <pod-name> --since=10m
# 查看 Pod 崩溃前的最后 50 行日志
kubectl logs <pod-name> --previous --tail=50
```

容器重启后，`--previous` 可以查看上一次实例的日志；多容器 Pod 需要用 `-c` 指定容器。

### 6. kubectl exec

```bash
kubectl exec -it <pod-name> -- bash
kubectl exec -it <pod-name> -- sh
kubectl exec -it <pod-name> -c <container> -- bash
kubectl exec <pod-name> -- cat /etc/resolv.conf
kubectl exec -it dns-test -- nslookup kubernetes.default
```

没有 bash 时可以用 sh；不进入交互式 shell 时，直接在 `--` 后面写命令即可，例如查看 DNS 解析。

### 7. kubectl apply

```bash
kubectl apply -f pod.yaml
kubectl apply -f pod.yaml --dry-run=client
kubectl apply -f pod.yaml --dry-run=server
kubectl apply -f .
kubectl apply -f - <<EOF
apiVersion: v1
kind: Pod
metadata:
  name: test
spec:
  containers:
  - name: nginx
    image: nginx
EOF
```

`--dry-run=client` 只做本地校验，`--dry-run=server` 交给服务端校验；`-f -` 可以从标准输入读取 YAML。

### 8. kubectl delete

```bash
kubectl delete pod <pod-name>
kubectl delete -f pod.yaml
kubectl delete pods --all
kubectl delete pods -l app=nginx
kubectl delete pod <pod-name> --grace-period=0 --force
```

`--grace-period=0 --force` 属于强制删除，适合处理卡住的 Pod，平时应谨慎使用。

### 9. kubectl rollout

```bash
kubectl rollout status deployment/nginx
kubectl rollout history deployment/nginx
kubectl rollout undo deployment/nginx
kubectl rollout undo deployment/nginx --to-revision=2
kubectl rollout restart deployment/nginx
kubectl rollout pause deployment/nginx
kubectl rollout resume deployment/nginx
```

回滚后可以用 `kubectl rollout status deployment/nginx` 确认进度；`--to-revision=2` 指定回滚到的版本。

## imperative 命令：先生成 YAML 再修改

有些题目只需要快速写出一份资源定义。可以用 `--dry-run=client -o yaml` 先生成模板，再按题目要求编辑：

```bash
kubectl run nginx --image=nginx --dry-run=client -o yaml > pod.yaml
kubectl create deployment web --image=nginx --dry-run=client -o yaml > deploy.yaml
```

生成的 YAML 只是起点，提交前仍要检查 labels、ports、volumes 等字段是否符合题目要求。

## 备考提醒

- **以官方考纲为准**：知识域与权重可能随版本调整，本文的分周安排只是学习顺序，不替代考纲。
- 每个实验都在自己的练习集群中完成，并写一份操作记录；遇到错误就记下现象、原因和修复命令。
- 考前确认官方允许的参考资料、身份要求与考试环境；模拟考试后优先补弱项，不要只追求刷题数量。
