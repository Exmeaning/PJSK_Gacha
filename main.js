// ==UserScript==
// @name         PJSK 抽卡记录自动同步助手 
// @namespace    http://tampermonkey.net/
// @version      1.0
// @description  自动抓取 PJSK 抽卡记录 上传至Snowybot服务器
// @author       SnowyBot
// @match        https://cs.dailygn.com/*
// @grant        none
// @run-at       document-start
// ==/UserScript==

(function() {
    'use strict';

    // === 配置区域 ===
    const WORKER_URL = "https://autogacha.exmeaning.workers.dev"; 
    const WORKER_SECRET = "snowy_secret_123"; 

    const CONST_TOOL_ID = "7468983935502916403";
    const TRIGGER_PATH = "/customer_service/web/function_switch/get/v2";
    const GACHA_API_URL = "https://cs.dailygn.com/customer_service/web/tool/self/data_query";

    let hasUploaded = false;

    console.log("📡 PJSK 同步脚本 v1.0 就绪...");

    const originalFetch = window.fetch;

    window.fetch = async function(url, options) {
        if (url && url.toString().includes(TRIGGER_PATH) && !hasUploaded) {
            console.log("⚡ 捕获登录请求...");
            
            if (options && options.headers) {
                hasUploaded = true;
                // 延迟执行，确保页面稳定
                setTimeout(() => performSilentSync(options.headers), 1500);
            }
        }
        return originalFetch(url, options);
    };

    async function performSilentSync(headers) {
        try {
            showDialog("⏳ 正在后台同步14天内抽卡记录...", "loading");

            // --- 1. 健壮的 ID 提取 ---
            // 有时候 fetch header 是 Headers 对象，有时候是普通对象，且大小写不一定
            let roleId = "unknown";
            
            // 尝试多种方式获取 x-role-id
            if (headers instanceof Headers) {
                roleId = headers.get("x-role-id") || headers.get("X-Role-Id");
            } else {
                // 普通对象，遍历查找不区分大小写的 key
                const key = Object.keys(headers).find(k => k.toLowerCase() === 'x-role-id');
                if (key) roleId = headers[key];
            }

            if (!roleId || roleId === "unknown") {
                console.error("无法提取 Role ID", headers);
                showDialog("❌ ID 提取失败，请联系管理员", "error");
                return;
            }

            const userId = roleId.split("_")[0]; // 提取 7521...
            console.log(`👤 提取到用户 ID: ${userId}`);

            // --- 2. 拉取数据 ---
            const gameResponse = await originalFetch(GACHA_API_URL, {
                method: "POST",
                headers: { ...headers, "Content-Type": "application/json" },
                body: JSON.stringify({
                    "tool_id": CONST_TOOL_ID,
                    "filter_conditions": [],
                    "page_index": 1,
                    "page_size": 3000
                })
            });

            if (!gameResponse.ok) throw new Error("游戏接口请求失败");
            const gameData = await gameResponse.json();

            if (!gameData.data || gameData.data.length === 0) {
                showDialog("⚠️ 未查询到抽卡记录", "warning");
                return;
            }

            // --- 3. 上传到 GitHub ---
            const workerResponse = await originalFetch(WORKER_URL, {
                method: "POST",
                headers: { 
                    "Content-Type": "application/json",
                    "X-Secret-Key": WORKER_SECRET
                },
                body: JSON.stringify({
                    "user_id": userId,       // 明确传递 ID
                    "role_id_full": roleId,
                    "gacha_data": gameData
                })
            });

            if (workerResponse.ok) {
                const res = await workerResponse.json();
                console.log("Upload success:", res);
                showDialog(`✅ 同步成功！\nID: ${userId}\n记录数: ${gameData.data.length}`, "success");
            } else {
                const errText = await workerResponse.text();
                throw new Error(errText);
            }

        } catch (e) {
            console.error(e);
            showDialog(`❌ 同步失败: ${e.message}`, "error");
            hasUploaded = false; // 允许重试
        }
    }

    // --- UI 提示框组件 ---
    function showDialog(message, type) {
        // 先移除旧的
        const old = document.getElementById('pjsk-sync-dialog');
        if (old) old.remove();

        const dialog = document.createElement('div');
        dialog.id = 'pjsk-sync-dialog';
        
        // 根据类型设置颜色
        let bgColor = "rgba(0, 0, 0, 0.85)"; // 默认黑
        if (type === "success") bgColor = "rgba(46, 204, 113, 0.9)"; // 绿
        if (type === "error") bgColor = "rgba(231, 76, 60, 0.9)";   // 红
        if (type === "warning") bgColor = "rgba(243, 156, 18, 0.9)"; // 黄

        dialog.style.cssText = `
            position: fixed; top: 20%; left: 50%; transform: translateX(-50%);
            background: ${bgColor}; color: white;
            padding: 20px 30px; border-radius: 12px;
            font-size: 16px; line-height: 1.5; text-align: center;
            box-shadow: 0 10px 30px rgba(0,0,0,0.3);
            z-index: 100000; transition: opacity 0.3s;
            min-width: 300px;
        `;
        
        // 简单处理换行
        dialog.innerHTML = message.replace(/\n/g, '<br/>');

        // 如果不是 loading 状态，添加关闭按钮
        if (type !== "loading") {
            const closeBtn = document.createElement("div");
            closeBtn.innerText = "×";
            closeBtn.style.cssText = "position: absolute; top: 5px; right: 10px; cursor: pointer; font-size: 20px;";
            closeBtn.onclick = () => dialog.remove();
            dialog.appendChild(closeBtn);

            // 5秒后自动消失
            setTimeout(() => {
                dialog.style.opacity = "0";
                setTimeout(() => dialog.remove(), 300);
            }, 5000);
        }

        document.body.appendChild(dialog);
    }

})();
