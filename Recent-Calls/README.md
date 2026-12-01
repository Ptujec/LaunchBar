# LaunchBar Action: Recent Calls

*[→ See a list of all my actions here.](https://ptujec.github.io/launchbar)* 

<img src="01.jpg" width="627"/>

This action shows your recent calls from the Phone app, so you can call people back with a few keystrokes.

The action is associated with the Phone app, so you can simply select the app and press `space` to view your recent calls.

Calls are sorted newest first. Consecutive calls from the same number in the same direction are grouped, e.g. `Missed (3)`. Answered calls show their duration, and FaceTime calls are labeled as audio or video. Missed calls have a red icon.

Type to narrow down results. Press `enter` on a call to dial the number. Contact names are shown when a match is found in your contacts.

The action is available in English and German.

## Installation & Requirements (IMPORTANT!)

Unfortunately, in order to run smoothly, actions written in Swift need to be both "unquarantined" and compiled. I made [a dedicated action that does both](https://github.com/Ptujec/LaunchBar/tree/master/Compile-Swift-Action#readme). Run the `.lbaction` bundle of this action through the compile action before you start using it.

This action requires:

- **macOS 27.2** or later.
- **Full Disk Access** for LaunchBar, to read the call history in `~/Library/Application Support/CallHistoryDB/`. Without it, the action shows a hint that links to the privacy settings.
- **Contacts access** to show names instead of numbers. You will be prompted for it. You can also get to the respective privacy settings when you hit `enter` on the alert message in the LaunchBar interface.
- **Accessibility access** for LaunchBar (System Events UI scripting). It is needed to click the call button when you place a call.

Let me know if you need help.

## Download & Update

[Click here](https://github.com/Ptujec/LaunchBar/archive/refs/heads/master.zip) to download this LaunchBar action along with all the others. Or simply use [LaunchBar Repo Updates](https://github.com/Ptujec/LaunchBar/tree/master/LB-Repo-Updates#launchbar-repo-updates-action)! It helps automate updating existing and installing new actions.

## Known Limitations

### Potential Database Issues

There is no official API to access call history. So this action is reading `~/Library/Application Support/CallHistoryDB/CallHistory.storedata`, a Core Data SQLite database. Apple may change its location or structure in future macOS versions.

Don't blame me if something goes wrong. And I can't promise that it will work.

### Placing Calls Uses UI Scripting

After opening the call URL (`tel://`, `facetime://` or `facetime-audio://`), the action waits three seconds and clicks a button in Notification Center. This depends on the layout of Notification Center, so it may break after a macOS update. The call URL is opened either way, so the worst that can happen is that you may need to confirm the call manually.

### Contact Matching

Numbers stored without a country code are matched by their national part, which needs at least seven digits. This can occasionally pick the wrong contact.

### LaunchBar Limitations

Items don't automatically update until you run the action again. So new calls only appear after a new run.

The action reads up to 500 recent calls and shows up to 20 groups. Contact names are cached, so on the initial run the action might take a second.

**If you want to renew cached contacts hold `command` when running the action.**

Cached data is stored in the actions support path (`~/Library/Application Support/LaunchBar/Action Support/ptujec.LaunchBar.action.RecentCalls`).