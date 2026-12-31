package studioreporter

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	sdk "github.com/Pi-in-Go/PiG/extensions/sdk"
)

const maxHistoryPerAgent = 25

var slugRe = regexp.MustCompile(`[^a-z0-9_-]+`)

type DeskReport struct {
	AgentName      string  `json:"agentName"`
	Role           string  `json:"role"`
	Studio         string  `json:"studio,omitempty"`
	Status         string  `json:"status"`
	Summary        string  `json:"summary"`
	ScreenshotPath string  `json:"screenshotPath,omitempty"`
	RecordingPath  string  `json:"recordingPath,omitempty"`
	PlaytestURL    string  `json:"playtestUrl,omitempty"`
	Question       string  `json:"question,omitempty"`
	CheckPassed    *bool   `json:"checkPassed,omitempty"`
	PortalCommand  string  `json:"portalCommand,omitempty"`
	UpdatedAt      string  `json:"updatedAt"`
	History        []Entry `json:"history"`
}

type Entry struct {
	Status         string `json:"status"`
	Summary        string `json:"summary"`
	ScreenshotPath string `json:"screenshotPath,omitempty"`
	RecordingPath  string `json:"recordingPath,omitempty"`
	PlaytestURL    string `json:"playtestUrl,omitempty"`
	Question       string `json:"question,omitempty"`
	CheckPassed    *bool  `json:"checkPassed,omitempty"`
	Timestamp      string `json:"timestamp"`
}

func slugify(name string) string {
	s := strings.ToLower(strings.TrimSpace(name))
	s = slugRe.ReplaceAllString(s, "-")
	s = strings.Trim(s, "-")
	if s == "" {
		return "worker"
	}
	return s
}

func reportsDir(cwd string) string {
	if strings.TrimSpace(cwd) == "" {
		cwd, _ = os.Getwd()
	}
	return filepath.Join(cwd, ".lumon", "reports")
}

func stringParam(params map[string]any, key string) string {
	v, _ := params[key].(string)
	return strings.TrimSpace(v)
}

func boolPtrParam(params map[string]any, key string) *bool {
	raw, exists := params[key]
	if !exists || raw == nil {
		return nil
	}
	b, ok := raw.(bool)
	if !ok {
		return nil
	}
	return &b
}

func loadAllReports(dir string) ([]DeskReport, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, nil
		}
		return nil, err
	}
	out := make([]DeskReport, 0, len(entries))
	for _, ent := range entries {
		if ent.IsDir() || !strings.HasSuffix(ent.Name(), ".json") {
			continue
		}
		raw, err := os.ReadFile(filepath.Join(dir, ent.Name()))
		if err != nil {
			continue
		}
		var rep DeskReport
		if err := json.Unmarshal(raw, &rep); err != nil {
			continue
		}
		out = append(out, rep)
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].AgentName < out[j].AgentName
	})
	return out, nil
}

func Extension() *sdk.Extension {
	e := sdk.New("studio-reporter")

	e.ToolWithGuidelines(
		"studio_report",
		"Publish a structured desk status report (with optional screenshot path, pass/fail check, and game portal command) to the Lumon 3D Studio cubicle monitor.",
		sdk.Schema{
			"type": "object",
			"properties": map[string]any{
				"agentName":      map[string]any{"type": "string", "description": "Employee nameplate (e.g. Finn, Owen, Helly, Mark)"},
				"role":           map[string]any{"type": "string", "description": "Desk assignment sign (e.g. Terrain Builder, Weather Capture, Gameplay Physics)"},
				"studio":         map[string]any{"type": "string", "description": "Game studio room name (e.g. Black Gold, Rootfall, Hank)"},
				"status":         map[string]any{"type": "string", "enum": []string{"working", "blocked", "review", "done"}, "description": "Current desk state"},
				"summary":        map[string]any{"type": "string", "description": "Concise progress or blocker summary shown on the desk monitor"},
				"screenshotPath": map[string]any{"type": "string", "description": "Optional workspace-relative screenshot path captured from the game build"},
				"recordingPath":  map[string]any{"type": "string", "description": "Workspace-relative MP4 or WebM playtest recording, at most 32 MiB"},
				"playtestUrl":    map[string]any{"type": "string", "description": "Running local game URL on localhost or 127.0.0.1"},
				"question":       map[string]any{"type": "string", "description": "Decision needed from the studio director"},
				"checkPassed":    map[string]any{"type": "boolean", "description": "Check result displayed on the monitor as PASS or FAIL. Set true only if the requested behavior was exercised and worked. Omit it while anything requested is unverified"},
				"portalCommand":  map[string]any{"type": "string", "description": "Optional shell command to launch the game prototype from the studio wall portal"},
			},
			"required": []string{"agentName", "role", "status", "summary"},
		},
		[]string{
			"Use studio_report whenever you start a milestone, hit a blocker, capture a preview screenshot, or finish verifying a change so your Lumon 3D cubicle monitor stays accurate.",
		},
		publish,
	)

	e.Command("studio-publish", "Publish a playtest report as JSON without a model turn.", func(ctx sdk.Context, args string) error {
		var params map[string]any
		if err := json.Unmarshal([]byte(args), &params); err != nil {
			return err
		}
		if _, err := publish(ctx, params); err != nil {
			return err
		}
		ctx.Notify("Published playtest report for "+stringParam(params, "agentName"), "info")
		return nil
	})
	registerRoster(e)
	return e
}

func publish(ctx sdk.Context, params map[string]any) (any, error) {
	agentName := stringParam(params, "agentName")
	role := stringParam(params, "role")
	status := stringParam(params, "status")
	summary := stringParam(params, "summary")
	if agentName == "" || role == "" || summary == "" {
		return nil, fmt.Errorf("agentName, role, and summary are required")
	}
	switch status {
	case "working", "blocked", "review", "done":
	default:
		status = "working"
	}

	dir := reportsDir(ctx.Cwd())
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	target := filepath.Join(dir, slugify(agentName)+".json")

	var existing DeskReport
	if raw, err := os.ReadFile(target); err == nil {
		_ = json.Unmarshal(raw, &existing)
	}

	now := time.Now().UTC().Format(time.RFC3339)
	passed := boolPtrParam(params, "checkPassed")
	shot := stringParam(params, "screenshotPath")
	recording := stringParam(params, "recordingPath")
	play := stringParam(params, "playtestUrl")
	question := stringParam(params, "question")

	history := append(existing.History, Entry{
		Status:         status,
		Summary:        summary,
		ScreenshotPath: shot,
		RecordingPath:  recording,
		PlaytestURL:    play,
		Question:       question,
		CheckPassed:    passed,
		Timestamp:      now,
	})
	if len(history) > maxHistoryPerAgent {
		history = history[len(history)-maxHistoryPerAgent:]
	}

	portal := stringParam(params, "portalCommand")
	if portal == "" {
		portal = existing.PortalCommand
	}
	studio := stringParam(params, "studio")
	if studio == "" {
		studio = existing.Studio
	}

	rep := DeskReport{
		AgentName:      agentName,
		Role:           role,
		Studio:         studio,
		Status:         status,
		Summary:        summary,
		ScreenshotPath: shot,
		RecordingPath:  recording,
		PlaytestURL:    play,
		Question:       question,
		CheckPassed:    passed,
		PortalCommand:  portal,
		UpdatedAt:      now,
		History:        history,
	}

	data, err := json.MarshalIndent(rep, "", "  ")
	if err != nil {
		return nil, err
	}
	tmp, err := os.CreateTemp(dir, ".report-*")
	if err != nil {
		return nil, err
	}
	defer os.Remove(tmp.Name())
	_, writeErr := tmp.Write(append(data, '\n'))
	if err := tmp.Close(); err != nil {
		return nil, err
	}
	if writeErr != nil {
		return nil, writeErr
	}
	if err := os.Rename(tmp.Name(), target); err != nil {
		return nil, err
	}

	ctx.SetStatus("studio-desk", fmt.Sprintf("%s (%s) · %s", agentName, role, status))
	return map[string]any{
		"ok":           true,
		"path":         target,
		"historyCount": len(history),
		"report":       rep,
	}, nil
}

func registerRoster(e *sdk.Extension) {
	e.Tool(
		"studio_roster",
		"List all employee desk reports recorded in .lumon/reports/ for the current game studio workspace.",
		sdk.Schema{"type": "object", "properties": map[string]any{}},
		func(ctx sdk.Context, _ map[string]any) (any, error) {
			reports, err := loadAllReports(reportsDir(ctx.Cwd()))
			if err != nil {
				return nil, err
			}
			return map[string]any{
				"count":   len(reports),
				"reports": reports,
			}, nil
		},
	)

	e.Command("studio-reports", "Show recorded Lumon studio employee desk reports.", func(ctx sdk.Context, _ string) error {
		reports, err := loadAllReports(reportsDir(ctx.Cwd()))
		if err != nil {
			return err
		}
		if len(reports) == 0 {
			ctx.Notify("No desk reports yet in .lumon/reports/", "info")
			return nil
		}
		lines := make([]string, 0, len(reports))
		for _, r := range reports {
			lines = append(lines, fmt.Sprintf("%s (%s) [%s]: %s", r.AgentName, r.Role, r.Status, r.Summary))
		}
		ctx.Notify(strings.Join(lines, "\n"), "info")
		return nil
	})
}
