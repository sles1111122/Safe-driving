# Safe-driving 逐事件資料字典 v1

## 收集與匯出

1. 在[測驗紀錄](https://sles1111122.github.io/Safe-driving/records.html)確認目前編號。第一位自動產生，換人按「下一位受測者」。同一人回測可從下拉選單切回曾有紀錄的編號，切換後重新選標籤。請勿填寫姓名、學號或聯絡資料。
2. 階段、難度可留空。設定後再開啟關卡，測驗開始時鎖定標籤。第一、三關在場景就緒時開始，第二、四關在按下開始後記錄。重新開始會另開一次測驗。
3. 各關結算的「下載事件明細 CSV」使用同一組欄位，既有摘要下載仍保留。首頁的「測驗紀錄與合併匯出」可下載單次、目前編號或本瀏覽器全部紀錄。CSV 使用 UTF-8 BOM，時間為 UTC ISO 8601，布林值 true / false，缺值為空。匯入試算表時請將識別碼當作文字。
4. 使用同一網站來源的 localStorage，不上傳、不跨裝置同步。換瀏覽器、無痕模式、清除網站資料或超過容量可能造成紀錄不可用。出現儲存警告時請先下載當次明細。共用裝置的其他使用者也能讀取或匯出這些匿名紀錄，請控管使用權並定期備份。編號只能關聯場次，不能驗證身分。同一編號請一次只開一個測驗，平行分頁可能取得相同次序，以 run_id 區分。
5. 不會回填升級前的測驗，不含範例受測者或 AI。每完成一輪四關應有 9 + 9 + 6 + 9 = 33 個完成事件。沒有開始任何事件就離開的場次只留一列場次資訊，event_id 空白，不計入事件數。

## 共用欄位

| 欄位 | 定義 |
|---|---|
| schema_version | 資料格式版本，目前為 1 |
| participant_id | 本機亂數產生的匿名編號，跨關沿用 |
| phase | pre 前測、training 訓練、post 後測，預設空白 |
| difficulty | easy、medium、hard，預設空白。僅標籤，不調整遊戲 |
| game | decision 路口決策、reaction 危機瞬間、control 精準駕駛挑戰、distance 距離與速度感知 |
| test_order | 同一編號跨關的測驗開始序號，從 1 起，中斷也占一次 |
| run_id | 每次測驗的隨機識別碼 |
| run_status / event_status | in_progress 進行中或未正常結束、completed 完成、interrupted 離開時中斷 |
| started_at / ended_at | 整次測驗開始與結束時間 |
| planned_events | 該關預定任務數 |
| input_device | 觀測到受信任的駕駛鍵盤事件為 keyboard，未觀測留空。不儲存原始按鍵串或裝置指紋 |
| event_id / event_order / event_type | 場次識別碼加場內序號、場內次序（從 1 起）、情境名稱 |
| event_started_at / event_ended_at | 事件記錄區間的起訖時間，包含等待與暫停，不能相減當反應時間 |
| response_key | 觀測的按鍵代碼，第二關 ArrowDown 或 Space，非完整操作軌跡 |
| response_status | valid 有效、early 刺激前已按住、no_response 窗口內未按指定鍵、interrupted 計時或測驗中斷、not_measured 無適用計時或未觀測提示、pending 等待反應、unresolved 時間精度不足 |
| reaction_ms | 只有 valid 填正值，依瀏覽器單調時鐘計算。空白不可補零。刺激時間為程式觸發點，未校正螢幕、音效及輸入延遲 |
| success / error_type | 原判定可用時記布林值，沒有二元判定或中斷留空。錯誤為第一關原文或下列代碼，空白代表無已記錄錯誤 |
| collisions | 第三、四關任務期間碰撞次數，含重試 |
| run_collisions / run_short_gap_count / run_short_gap_s | 第二、四關整場碰撞數，第四關整場過近次數與秒數。場次值在各列重複，按 run_id 取一次，勿加總 |

## 各關觀測範圍

### 路口決策

從路口情境啟動至通過。topic 是原路權分類，side 是來源方向（-1 左、1 右、0 無），signalized 表示有號誌。stopped、slowed 為原程式的線前停穩及低速旗標，stop_required 表示支線或情境曾觸發停讓要求。crossing_kmh 是越過停止線時速，crossing_light 是當時燈色 red / yellow / green，無號誌留空。elapsed_s 是情境啟動後的模擬秒數。success 與 error_type 取原通過結果和最終錯誤，不重算分數。

反應為情境啟動到越線前第一次按 ↓。沒有按煞車可能是合理通行，不能以 no_response 直接判失敗。尚無視線、油門放開時點、所有同時違規的獨立標記。

### 危機瞬間

只收實際觸發的九次危機，不含背景路口。沿用危機觸發至首次煞車的原始毫秒數與 4 秒窗口，pre_brake 表示已按住煞車，timing_interrupted 表示原計時中斷，hit 表示該事件碰撞。side 僅用於行人來向。success 表示未碰撞，計時中斷且無可判定結果留空。collision 為碰撞，interrupted 為中斷。非事件碰撞只計在整場總數。原本畫面與平均計算保留，資料匯出對無法解析的 0 ms 留空。

尚無可靠的實際聽見鈴聲、受干擾程度或危機辨識時間。

### 精準駕駛挑戰

每個指定任務一列，碰撞回復不重複建立任務。min_clearance_m 為原有最小車身淨距（公尺）。left_signal、right_signal 是開始動作時是否打對方向燈。left_delay_s、right_delay_s 為打燈至動作的模擬秒數，left_action、right_action 為 start 起步或 steer 轉向。未打燈不填延遲，非超車任務的右側欄位留空。outcome 為完成結果，success=true 只表示最終完成，collision_retry 表示過程碰撞後重試。

無統一的突發刺激，反應時間留空。距離與打燈指標沿用原有回復後的任務紀錄，沒有逐次失敗路徑、每次重試明細或確認看後視鏡的證據。

### 距離與速度感知

從每次情境準備至換題。red_stop 表示本次減速含紅燈。short_gap_count、short_gap_s 為原本過近次數與累計秒數。跨情境的連續過近只在起始事件計次，秒數按情境拆分。outcome 保留原反應文字，error_type 可含 short_gap、collision，以 | 分隔。此關沒有原生整體二元通過規則，success 留空。

減速取觸發後前車首次減速至 ↓，長鳴取首次播放至 ←，短鳴取首次播放至 ↑（截至催促結束）。音效關閉或無播放環境不計鳴笛反應。連續油門或方向操作可能早於提示，early 不代表錯誤。沒有每幀軌跡、每段過近的起訖、實際路況或法規違規標註。

## 合併分析注意

依 event_id 去重，重複匯出時保留最新完成狀態。離頁時以 pagehide 寫入中斷，若強制關閉程序或斷電，可能只剩最近一次 in_progress 快照。一般暫停不會另開場次。建議先篩選 completed 事件，分析反應時間再限定 valid，按遊戲及事件分組。三種不同反應窗口和打燈延遲不可直接混算。後續分割訓練集與驗證集時按 participant_id 分組，避免同一人的不同場次跨集合。
