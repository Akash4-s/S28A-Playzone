using System;
using System.Collections;
using System.Text;
using UnityEngine;
using UnityEngine.Networking;

namespace IRTS.Save
{
    [Serializable]
    public sealed class CreateSessionRequest
    {
        public string userId;
        public string trainNumber;
        public string routeId;
        public string scenarioId;
        public string operatingDate;
    }

    [Serializable]
    public sealed class CheckpointRequest
    {
        public double simulationTimeSec;
        public string currentEdgeId;
        public double distanceAlongEdgeMeters;
        public double speedMps;
        public int nextStopSequence;
    }

    [Serializable]
    public sealed class CompleteSessionRequest
    {
        public int score;
        public int onTimeStops;
        public int totalStops;
        public int overspeedViolations;
        public int signalViolations;
    }

    /// <summary>
    /// Section 11.3 & 12.1: UnityWebRequest client for fetching versioned route/timetable data
    /// and persisting checkpoints and journey results to the NestJS backend.
    /// </summary>
    public sealed class SaveGameClient : MonoBehaviour
    {
        private string _baseUrl = "http://localhost:3001/api/v1";

        public void Configure(string apiBaseUrl)
        {
            if (!string.IsNullOrWhiteSpace(apiBaseUrl))
            {
                _baseUrl = apiBaseUrl.TrimEnd('/');
            }
        }

        public IEnumerator GetJson(string path, Action<string> onSuccess, Action<string> onError)
        {
            using var req = UnityWebRequest.Get($"{_baseUrl}{path}");
            yield return req.SendWebRequest();
            if (req.result == UnityWebRequest.Result.Success)
            {
                onSuccess?.Invoke(req.downloadHandler.text);
            }
            else
            {
                onError?.Invoke(req.error);
            }
        }

        public IEnumerator PostJson(string path, string jsonBody, Action<string> onSuccess, Action<string> onError)
        {
            using var req = new UnityWebRequest($"{_baseUrl}{path}", UnityWebRequest.kHttpVerbPOST);
            byte[] bodyRaw = Encoding.UTF8.GetBytes(jsonBody);
            req.uploadHandler = new UploadHandlerRaw(bodyRaw);
            req.downloadHandler = new DownloadHandlerBuffer();
            req.SetRequestHeader("Content-Type", "application/json");
            yield return req.SendWebRequest();
            if (req.result == UnityWebRequest.Result.Success)
            {
                onSuccess?.Invoke(req.downloadHandler.text);
            }
            else
            {
                onError?.Invoke(req.error);
            }
        }
    }
}
