package stencil

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"sort"
	"strings"
	"time"

	sdk "github.com/Pi-in-Go/PiG/extensions/sdk"
)

const (
	defaultCloudOrigin = "https://cloud.stencil.so"
	providerID         = "stencil"
)

func cloudOrigin() string {
	raw := strings.TrimSpace(os.Getenv("STENCIL_CLOUD_URL"))
	if raw == "" {
		return defaultCloudOrigin
	}
	raw = strings.TrimRight(raw, "/")
	raw = strings.TrimSuffix(raw, "/v1")
	if raw == "" {
		return defaultCloudOrigin
	}
	return raw
}

func apiAndBaseForModel(modelID, origin string) (apiName, baseURL string) {
	switch {
	case strings.HasPrefix(modelID, "anthropic/"):
		// PiG's anthropic-messages adapter posts to <baseUrl>/v1/messages?beta=true.
		return "anthropic-messages", origin
	case strings.HasPrefix(modelID, "openai/"):
		return "openai-responses", origin + "/v1"
	default:
		return "openai-completions", origin + "/v1"
	}
}

type bundledSpec struct {
	id            string
	name          string
	contextWindow int
	maxTokens     int
	reasoning     bool
	imageInput    bool
	inputCost     float64
	outputCost    float64
	cacheRead     float64
	cacheWrite    float64
}

var defaultRoster = []bundledSpec{
	{id: "deepseek/deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash", contextWindow: 1048576, maxTokens: 384000, reasoning: true, imageInput: true},
	{id: "anthropic/claude-opus-5-6", name: "Claude Opus 5.6", contextWindow: 1000000, maxTokens: 128000, reasoning: true, imageInput: true},
	{id: "anthropic/claude-opus-5-5", name: "Claude Opus 5.5", contextWindow: 1000000, maxTokens: 128000, reasoning: true, imageInput: true},
	{id: "anthropic/claude-sonnet-5-6", name: "Claude Sonnet 5.6", contextWindow: 1000000, maxTokens: 128000, reasoning: true, imageInput: true},
	{id: "anthropic/claude-sonnet-5-5", name: "Claude Sonnet 5.5", contextWindow: 1000000, maxTokens: 128000, reasoning: true, imageInput: true},
	{id: "anthropic/claude-haiku-5-5", name: "Claude Haiku 5.5", contextWindow: 1000000, maxTokens: 128000, reasoning: true, imageInput: true, inputCost: 0.1, outputCost: 0.5, cacheRead: 0.01, cacheWrite: 0.125},
	{id: "anthropic/claude-fable-5-2", name: "Claude Fable 5.2", contextWindow: 1000000, maxTokens: 128000, reasoning: true, imageInput: true, inputCost: 8, outputCost: 40, cacheRead: 0.2, cacheWrite: 10},
	{id: "openai/gpt-6.3-astra", name: "GPT-6.3 Astra", contextWindow: 1050000, maxTokens: 128000, reasoning: true, imageInput: true},
	{id: "openai/gpt-6.2-sol", name: "GPT-6.2 Sol", contextWindow: 1050000, maxTokens: 128000, reasoning: true, imageInput: true},
	{id: "openai/gpt-6.2-astra", name: "GPT-6.2 Astra", contextWindow: 1050000, maxTokens: 128000, reasoning: true, imageInput: true},
	{id: "openai/gpt-6.1-terra", name: "GPT-6.1 Terra", contextWindow: 1050000, maxTokens: 128000, reasoning: true, imageInput: true},
	{id: "openai/gpt-6-astra", name: "GPT-6 Astra", contextWindow: 1050000, maxTokens: 128000, reasoning: true, imageInput: true},
	{id: "openai/gpt-6-luna", name: "GPT-6 Luna", contextWindow: 1050000, maxTokens: 128000, reasoning: true, imageInput: true},
	{id: "google/gemini-4-neon", name: "Gemini 4 Neon", contextWindow: 1048576, maxTokens: 131072, reasoning: true, imageInput: true},
	{id: "google/gemini-4-helium", name: "Gemini 4 Helium", contextWindow: 1048576, maxTokens: 65536, reasoning: true, imageInput: true},
	{id: "google/gemini-4-hydrogen", name: "Gemini 4 Hydrogen", contextWindow: 1048576, maxTokens: 131072, reasoning: true, imageInput: true},
	{id: "google/gemini-4-carbon", name: "Gemini 4 Carbon", contextWindow: 1048576, maxTokens: 131072, reasoning: true, imageInput: true},
	{id: "meta/muse-glimmer-1.5", name: "Muse Glimmer 1.5", contextWindow: 1048576, maxTokens: 65536, reasoning: true, imageInput: true},
	{id: "xai/grok-4.7", name: "Grok 4.7", contextWindow: 500000, maxTokens: 128000, reasoning: true, imageInput: true},
	{id: "xai/grok-4.3", name: "Grok 4.3", contextWindow: 1000000, maxTokens: 128000, reasoning: true, imageInput: true},
	{id: "zai/glm-5.4", name: "GLM-5.4", contextWindow: 1048576, maxTokens: 131072, reasoning: true, imageInput: true},
}

func makeModelEntry(spec bundledSpec, origin string) map[string]any {
	apiName, baseURL := apiAndBaseForModel(spec.id, origin)
	input := []string{"text"}
	if spec.imageInput {
		input = []string{"text", "image"}
	}
	maxTok := spec.maxTokens
	if maxTok <= 0 {
		maxTok = 65536
	}
	ctxWin := spec.contextWindow
	if ctxWin <= 0 {
		ctxWin = 200000
	}
	return map[string]any{
		"id":            spec.id,
		"name":          spec.name,
		"api":           apiName,
		"baseUrl":       baseURL,
		"reasoning":     spec.reasoning,
		"input":         input,
		"contextWindow": ctxWin,
		"maxTokens":     maxTok,
		"cost": map[string]any{
			"input":      spec.inputCost,
			"output":     spec.outputCost,
			"cacheRead":  spec.cacheRead,
			"cacheWrite": spec.cacheWrite,
		},
	}
}

func bundledModels(origin string) []map[string]any {
	out := make([]map[string]any, 0, len(defaultRoster))
	for _, spec := range defaultRoster {
		out = append(out, makeModelEntry(spec, origin))
	}
	return out
}

type remoteModelsResponse struct {
	Data []remoteModelRow `json:"data"`
}

type remoteModelRow struct {
	ID            string   `json:"id"`
	Name          string   `json:"name"`
	Kind          string   `json:"kind"`
	ContextWindow int      `json:"context_window"`
	ContextLength int      `json:"context_length"`
	MaxTokens     int      `json:"max_tokens"`
	MaxOutput     int      `json:"max_output_tokens"`
	Reasoning     *bool    `json:"reasoning"`
	Input         []string `json:"input"`
	Capabilities  []string `json:"capabilities"`
}

func fetchLiveModels(ctx context.Context, origin, token string) ([]map[string]any, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	reqCtx, cancel := context.WithTimeout(ctx, 12*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, origin+"/v1/models", nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Accept", "application/json")

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		return nil, fmt.Errorf("stencil cloud rejected credential (HTTP %d)", resp.StatusCode)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("stencil cloud /v1/models returned HTTP %d", resp.StatusCode)
	}

	var payload remoteModelsResponse
	if err := json.Unmarshal(body, &payload); err != nil {
		return nil, fmt.Errorf("decode stencil /v1/models: %w", err)
	}
	if len(payload.Data) == 0 {
		return bundledModels(origin), nil
	}

	known := make(map[string]bundledSpec, len(defaultRoster))
	for _, spec := range defaultRoster {
		known[spec.id] = spec
	}

	models := make([]map[string]any, 0, len(payload.Data))
	seen := make(map[string]bool, len(payload.Data))
	for _, row := range payload.Data {
		id := strings.TrimSpace(row.ID)
		if id == "" || seen[id] {
			continue
		}
		// Skip non-chat hosted media or judge routes from the chat picker.
		if strings.HasPrefix(id, "fal/") || strings.HasPrefix(id, "jev-") {
			continue
		}
		if row.Kind != "" && row.Kind != "chat" {
			continue
		}
		seen[id] = true

		spec, ok := known[id]
		if !ok {
			name := strings.TrimSpace(row.Name)
			if name == "" {
				name = id
			}
			spec = bundledSpec{
				id:            id,
				name:          name,
				contextWindow: 200000,
				maxTokens:     65536,
				reasoning:     true,
				imageInput:    true,
			}
		}
		if row.Name != "" {
			spec.name = row.Name
		}
		if row.ContextWindow > 0 {
			spec.contextWindow = row.ContextWindow
		} else if row.ContextLength > 0 {
			spec.contextWindow = row.ContextLength
		}
		if row.MaxTokens > 0 {
			spec.maxTokens = row.MaxTokens
		} else if row.MaxOutput > 0 {
			spec.maxTokens = row.MaxOutput
		}
		if row.Reasoning != nil {
			spec.reasoning = *row.Reasoning
		}
		if len(row.Input) > 0 {
			hasImg := false
			for _, in := range row.Input {
				if in == "image" {
					hasImg = true
					break
				}
			}
			spec.imageInput = hasImg
		}
		models = append(models, makeModelEntry(spec, origin))
	}

	if len(models) == 0 {
		return bundledModels(origin), nil
	}
	sort.Slice(models, func(i, j int) bool {
		a, _ := models[i]["id"].(string)
		b, _ := models[j]["id"].(string)
		return a < b
	})
	return models, nil
}

func resolveToken(cred *sdk.Credential) string {
	if envKey := strings.TrimSpace(os.Getenv("STENCIL_API_KEY")); envKey != "" {
		return envKey
	}
	if cred != nil {
		for _, field := range []string{"access", "key", "apiKey", "token"} {
			if v := strings.TrimSpace(cred.String(field)); v != "" {
				return v
			}
		}
	}
	return ""
}

func Extension() *sdk.Extension {
	e := sdk.New("stencil")
	origin := cloudOrigin()

	oauthProvider := &sdk.OAuthProvider{
		Name:           "Stencil Cloud (omp pass)",
		IsSubscription: true,
		Login: func(cb *sdk.OAuthLoginCallbacks) (sdk.OAuthCredentials, error) {
			cb.OnProgress("Connect Stencil Cloud (omp pass) at " + origin)
			key, err := cb.OnPrompt(sdk.OAuthPrompt{
				Message:     "Paste your Stencil Cloud personal key (sk-omp-…) from https://stencil.so",
				Placeholder: "sk-omp-...",
			})
			if err != nil {
				return sdk.OAuthCredentials{}, err
			}
			key = strings.TrimSpace(key)
			if key == "" {
				return sdk.OAuthCredentials{}, errors.New("stencil key cannot be empty")
			}

			cb.OnProgress("Validating Stencil Cloud key against " + origin + "/v1/models …")
			models, err := fetchLiveModels(context.Background(), origin, key)
			if err != nil {
				return sdk.OAuthCredentials{}, err
			}
			cb.OnProgress(fmt.Sprintf("Authenticated with Stencil Cloud (%d chat models available)", len(models)))

			return sdk.OAuthCredentials{
				Access:  key,
				Refresh: key,
				Expires: time.Now().Add(365 * 24 * time.Hour).UnixMilli(),
			}, nil
		},
		RefreshToken: func(creds sdk.OAuthCredentials) (sdk.OAuthCredentials, error) {
			// Personal sk-omp- keys do not expire on a short OAuth TTL; keep token active.
			creds.Expires = time.Now().Add(365 * 24 * time.Hour).UnixMilli()
			return creds, nil
		},
		GetAPIKey: func(creds sdk.OAuthCredentials) string {
			if envKey := strings.TrimSpace(os.Getenv("STENCIL_API_KEY")); envKey != "" {
				return envKey
			}
			return strings.TrimSpace(creds.Access)
		},
	}

	e.RegisterProvider(providerID, sdk.ProviderConfig{
		"name":       "Stencil Cloud (omp pass)",
		"baseUrl":    origin + "/v1",
		"apiKey":     "$STENCIL_API_KEY",
		"api":        "openai-completions",
		"authHeader": true,
		"models":     bundledModels(origin),
		"oauth":      oauthProvider,
		"refreshModels": sdk.ProviderRefreshModelsFunc(func(rctx sdk.RefreshModelsContext) ([]map[string]any, error) {
			base := origin
			if strings.TrimSpace(rctx.BaseURL) != "" {
				base = strings.TrimSuffix(strings.TrimRight(strings.TrimSpace(rctx.BaseURL), "/"), "/v1")
			}
			if !rctx.AllowNetwork {
				return bundledModels(base), nil
			}
			token := resolveToken(rctx.Credential)
			if token == "" {
				return bundledModels(base), nil
			}
			return fetchLiveModels(rctx.Signal, base, token)
		}),
	})

	e.Command("stencil-status", "Show active Stencil Cloud origin and credential status.", func(ctx sdk.Context, _ string) error {
		src := "none (run /login stencil or export STENCIL_API_KEY in .envrc)"
		if strings.TrimSpace(os.Getenv("STENCIL_API_KEY")) != "" {
			src = "STENCIL_API_KEY env"
		}
		ctx.Notify(fmt.Sprintf("Stencil Cloud: %s · env auth: %s · bundled models: %d", origin, src, len(defaultRoster)), "info")
		return nil
	})

	return e
}
