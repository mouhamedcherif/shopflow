{{/* Labels communs recommandés par Kubernetes (app.kubernetes.io/*) */}}
{{- define "shopflow.labels" -}}
app.kubernetes.io/part-of: shopflow
app.kubernetes.io/managed-by: {{ .Release.Service }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
helm.sh/chart: {{ .Chart.Name }}-{{ .Chart.Version }}
{{- end }}

{{/* Sélecteur d'un composant : stable dans le temps (ne jamais y mettre la version) */}}
{{- define "shopflow.selector" -}}
app.kubernetes.io/name: {{ . }}
app.kubernetes.io/instance: shopflow
{{- end }}

{{- define "shopflow.dbUrl" -}}
{{- if .Values.postgres.enabled -}}
jdbc:postgresql://postgres:5432/{{ .Values.postgres.database }}
{{- else -}}
{{ required "postgres.externalUrl est obligatoire si postgres.enabled=false" .Values.postgres.externalUrl }}
{{- end }}
{{- end }}
