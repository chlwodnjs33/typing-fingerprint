# Q&A prep (12/9, English)

Short answers first. Say the number, then the reason. Do not defend a weak point; name it and say what it means.
Numbers are from the one final run (data cutoff Dec 7, 23:24; run at 23:29; 7 people on Day 3, 14 test samples).

---

**1. Only 7 people. Does this mean anything?**
It means the pattern is real for this group, not that it scales to thousands. Picking one of 7 is easier than one of a million. That is why we always show random guessing (1 in 7, 14%) and a 95% interval from resampling people. The "people" curve on the page stays around 80–87% from 2 to 7 people, but 7 is far too few to show how it would fall in a large group.

**2. Why is everyone on an iPhone? Is that a bias?**
Yes, it is a limit. Every participant happened to use an iPhone, so we cannot say how this works on Android keyboards. The good part: iPhone browsers hide how long a key is held, so we worked with the hardest case, and only the gaps between keys and the edits were available.

**3. Why not use key hold time like keyboard studies do?**
A phone browser does not report reliable key-down and key-up times for the on-screen keyboard. We only see when the text changes. That is why we added a second signal the browser can see: errors and how people fix them.

**4. You turned autocorrect off. Isn't that unrealistic?**
Autocorrect fixes typos for you, so it would hide the very behavior we measure, and it differs by keyboard. Turning it off measures the person, not the keyboard. With autocorrect on, correction features would carry less signal. We say this on slide 4, and it is one reason free, everyday typing is future work.

**5. People copied fixed sentences. Would free typing work?**
We don't know yet. Copying controls the content, so differences come from the person, not the words. The test sentences were new to each person, so the model never saw the exact text. Free typing is the next step.

**6. Why classical models and not deep learning?**
We have 34 usable sessions from 17 people, and only 7 people with all three days. Deep models such as transformer-based keystroke models are trained on tens of thousands of users. With this much data, a small model on 12 interpretable features is the honest choice, and the course methods let us see which features matter.

**7. Does correction behavior actually help? (RQ2)**
Adding typos, deleting and correction to rhythm gave +21 points (86% vs 64%), but the 95% interval, −14 to +57, includes zero. So: positive, not confirmed, with 7 people and 14 test samples. Adding only the correction episodes (x9–x12) changed nothing, 0 points.
If asked about single models: the main comparison uses each set's model chosen on Day 2 (random forest for C, logistic regression for A), so it mixes in the model difference. With the same model on both sides: random forest and gradient boosting +21 (interval +7 to +36), SVM +14, logistic regression 0. Those are secondary; the planned main comparison does not exclude zero.

**8. Did you tune on the test data?**
No. Models and settings were chosen on Day 2. The plan was written on Dec 5 (analysis/ANALYSIS_PLAN.md) and amended on Dec 6 and 7, each change dated and all before Day 3 was evaluated. Day 3 was evaluated once, at 23:29 on Dec 7.
The data cutoff was also written down before the run: we waited for one more person to finish Day 3, as the plan said, and then ran the evaluation once on 7 people. After the run we changed only explanation wording, never a number, feature or model.

**9. Why 5 sentences per sample?**
One sentence has only a few typos, so the error features are often empty. Five sentences take about a minute and give a stable estimate. The page shows accuracy for 1, 3, 5 and 10 sentences.

**10. Privacy: can this be misused?**
Yes. That is part of the point: typing alone can single you out. Participation was anonymous, the raw keystrokes stay with the team and will be deleted after the course, on the deletion date every participant saw and agreed to before starting. The public page shows only summaries.

**11. What is it good for?**
Continuous checking that the person using a phone is still its owner, without asking again for a password. It would add to a password, not replace it.

**12. What would you do with more time?**
More people and Android phones, autocorrect on as a second condition, free typing, and a test of whether someone can imitate another person's rhythm.

**13. Keystroke biometrics is old. What is new here?**
Prior work uses key hold time on keyboards (Killourhy & Maxion 2009), touch position in phone apps (Buschek et al. 2015), or deep models trained on thousands of users (TypeNet, TypeFormer). The closest study is Choi et al. 2021 (ETS): typing logs from essays by 3,110 people who took a writing test twice, asking whether two essays came from the same person. With gradient boosting, key-pair timing alone gave an equal error rate of 12.7%; writing-process features (pauses, backspacing, editing, bursts) alone gave 6.5%; together, 4.7%. We test the same idea in a different setting: a phone browser, short copied sentences, picking one person out of a group, and typo episodes measured directly (time to first delete, letters typed past the typo, time until fixed). We test on a later day and unseen sentences. We do not claim to be the first to use backspace features.

**14. Could the model be recognizing the phone, not the person?**
Partly, yes. Everyone typed on their own iPhone, so screen size, keyboard settings or event timing may differ by device and help identification. No device information goes into the features, but indirect effects can remain. A same-phone test is future work; we list this on the limitations slide.

**15. What happens when a sample has no typo?**
Then correction times do not exist. With five sentences per sample this is rare: about 3% (2.9%) of samples have no fixed typo. Those values are filled with the training median and a "missing" flag is added, so the model knows the value was absent. A real zero, such as zero typos per 100 letters, stays zero. Filling and scaling use training data only.

**16. Is correction behavior stable enough to be personal?**
Partly. Choi et al. 2021 found that editing events such as cutting text or jumping elsewhere had trivial correlations across a person's two essays, because people rarely make them and not the same way each time, but the speed of the first backspace in a run was very stable (correlation 0.89–0.90). Our x7, the pause before a delete run, is close to that feature. RQ1 tests this directly: set B, errors and correction only (x5–x12), against chance. It reached 57% against 14%.

**17. Day 3 (86%) is higher than Day 2 (75%) and the same day (79%). Shouldn't a later day be harder?**
The three bars are not the same race. Day 3 trains on two days, so the model has already seen how each person varies from day to day, and it picks among 7 people instead of 10 or 17. Chance is different too: 14%, 10% and 6%. With 14 test samples, one sample is 7 points, so 86% and 75% are within noise of each other. What we can say is that it still works on a later day, far above chance. On the same 7 people and test samples, training on Day 1 only gives 64% (95%: 36–86%), so two training days seem to help.
If asked about noise: training samples are random groups of five sentences, and in a development run a single random draw put Day 2 accuracy anywhere between 61% and 89%. So every prediction averages 10 draws.

**18. Could the sentences, not the person, drive the result?**
The test sentences are always new to the person being tested, but some other participants typed them during training, because sentence sets rotate by participant and day. That can pull a guess toward those people, which makes our numbers lower, not higher. Letter-pair features in the extended set E are the most exposed, so we do not use E as the main result.

**19. Did you try other models?**
Yes, as an exploratory check on Day 1 and Day 2 only, with fixed default settings, so nothing was chosen on these numbers (project page, "Exploratory"). Averaging the four models' probabilities scored highest, 91% same day and 85% next day, and a per-person Gaussian from the EM/GMM lecture reached 79% and 65%. The intervals overlap, so no model is clearly better, and we kept the planned main analysis instead of switching after looking.

**20. Shuffling x9–x11 costs nothing on the right of slide 11. So correction timing is useless?**
Not useless, but in this test they added nothing beyond rhythm and deleting. Adding x9–x12 to x1–x8 changed Day 3 accuracy by 0 points, and the correction features x9 to x11 (two times and one letter count) had no measurable importance. Their bars below zero are noise: x10's −6 points is less than one test sample (7 points). What carried identity was the rhythm: the pause before each new word (x4, about 34 points) and the median gap between keys (x1, about 10). x6 (how much people delete) and x12 (deleting a typo right away) helped a little, but less than one test sample (7 points), so that is within noise. Errors and correction alone still reached 57% against 14% chance, so they are personal, but most of that is already in the rhythm and deleting features. One reason may be that timing a correction needs a typo, and five sentences hold only a few.

**21. Who can the model choose from? Slide 4 shows more people on Day 1.**
Only the people who reached Day 3. Those who stopped after Day 1 or 2 have no test data, so they are left out of training as well: the model picks one of the 7 test participants, and chance is 1 in 7. Their sessions were still used in the earlier checks: the same-day and next-day numbers include them, which is why those groups are bigger.

**22. Is the "same day" number leaky?**
It is optimistic, not leaky by sentence: it trains on Day 1's 12 common sentences and tests on Day 1's 12 new ones, so no test sentence is seen in training. But both come from the same sitting, so mood, posture and phone grip are shared. That is why it is a pilot number, and the main result is a different day.

**23. Which model won?**
For all 12 features, Day 2 picked a random forest with maximum depth 8. Rhythm alone picked logistic regression with C = 10. On Day 3 with all 12 features, the four models scored 64% (logistic regression), 79% (SVM), 86% (random forest) and 86% (gradient boosting). With 14 test samples, one sample is 7 points, so we do not read much into the winner. The full table is on the project page.

**24. Does x9 measure when people notice a typo?**
Not directly. x9 is the time from the wrong letter to the first delete, so it includes noticing and deciding to act. That is why the slide says "how you start and finish a fix", not "notice". x12 is the share of fixed typos deleted before typing another letter.

**25. How do you find a typo that was fixed? It is not in the final text.**
Typos left in are found by aligning the submitted text with the target (edit distance). Fixed typos are found while typing: the moment the text stops matching the start of what the person finally submitted. Its timing gives x9 to x12.

**26. The extended set E reached 93%. Why is it not the main result?**
E adds about 90 letter-pair and timing features to the 12. We fixed C as the main set before the final run, and E was always a secondary check. Two reasons: with 103 features and 7 people a model can fit noise, and letter-pair features are the most exposed to sentence overlap (question 18). It does suggest that finer rhythm detail carries more identity, which is a direction for future work.

---

## Added after the final review (Dec 8)

**27. So RQ2 failed?**
Not failed, not confirmed. The estimate is +21 points, in the direction we expected, but the interval includes zero, so with 7 people we cannot rule out no effect. RQ1 did succeed: errors and correction alone reach 57% against 14% chance. The honest summary is "personal, but mostly overlapping with rhythm in this small group."

**28. 12 features, 7 people: isn't the model overfitting?**
That is why the test is on a different day with sentences the person never typed before; an overfit model would fail there. Settings were chosen on Day 2, not on the test day, and the chosen models are small: a random forest limited to depth 8, logistic regression with regularization. Each person has 80 training samples. Those samples are random groups of five drawn from the same few dozen sentences, so they are not 80 independent examples, which is one more reason we report intervals.

**29. Are the classes balanced?**
Yes. Every person has the same number of training samples (80) and test samples (2), so chance is exactly 1 in 7 and top-1 accuracy is not inflated by one large class.

**30. Any data leakage between training and test?**
We blocked the usual paths. Training and test are different days. Test sentences are new to the person being tested. Scaling and filling missing values use training data only. Sentences used in training are never put into a test sample. The remaining shared factor is the phone itself (question 14).

**31. Why not k-fold cross-validation?**
Our question is about another day. Random folds would mix samples from the same sitting into training and test, which is the optimistic "same day" number (79%). Splitting by day, with Day 2 as the validation day and Day 3 as the test, is the time-ordered version of a validation split.

**32. Why top-1 accuracy? What is EER?**
Top-1 answers our question directly: among the known people, is the right one ranked first? We also report top-3 and EER. EER is for the yes/no version, "is this the claimed person?": the threshold where false accepts equal false rejects. For all 12 features on Day 3: top-3 100%, EER 14%. Lower EER is better.

**33. Why random forest, and not gradient boosting?**
The rule was written down before Day 3: pick the best Day 2 top-1, break ties by top-3, then by mean rank. On Day 2 both scored 75% top-1 and 90% top-3; random forest had the better mean rank (1.55 vs 1.65), so it was chosen. On Day 3 both reached 86%, so the choice did not change the result.

**34. 14 test samples. How much can you trust 86%?**
12 of 14 correct. The exact binomial 95% interval is 57–98%, and the bootstrap over people gives 64–100%. Even the low end is far above 14% chance, so "better than guessing" is solid; the exact value is not. One sample moves accuracy by 7 points.

**35. Bootstrapping only 7 people: is that interval reliable?**
It is rough. With 7 people there are few distinct resamples, so we also show the exact binomial interval for the main numbers. We use both to say "clearly above chance", not to pin down a value.

**36. You ran many comparisons. Multiple-testing problem?**
There is one main comparison, C − A, fixed in the plan before the run. Everything else is labelled secondary or exploratory, and we did not correct those for multiple testing, so the starred same-model results on slide 11 should be read as hints, not findings.

**37. How did you handle consent and ethics?**
Before typing, each person saw a consent screen and had to tick it: what is recorded (the text, the editing process, timing and device information), that typing habits can identify a person, a deletion date, and a contact for questions or withdrawal; joining is voluntary and can stop at any time. People use an anonymous code; we do not store names. Only the team sees raw keystrokes, the page and slides show aggregates only, and the data is deleted after the course.

**38. Your milestone planned more people and sentences. What happened?**
Two things. First, collection was harder than planned: each person had to come back on three separate days, at least 24 hours apart, and many did not come back or started too late to reach Day 3 before our cutoff. We also cut a session from 40 to 26 sentences so it stays a few minutes long on a phone. Second, cleaning removed a lot: 23 people joined, but only 17 had a usable Day 1: we dropped 6 of the 40 sessions as empty, not typed on a phone, or incomplete, and in the end 10 had Day 2 and 7 had all three days. We chose strict cleaning over more data.
What it means: fewer people make the task easier and the intervals wider, which is why we always show chance levels and intervals.

**39. Slide 2 looks cherry-picked.**
It is one example, chosen to explain the idea, not as evidence. It even shows that Typist A's day 3 match is lower (0.24). The evidence is the 14 held-out test samples on slide 10.

**40. Which course methods did you use?**
Logistic regression, RBF-kernel SVM, random forest and gradient boosting as classifiers; standardization and median imputation in preprocessing; validation-set model selection; bootstrap intervals; permutation importance. On the project page, PCA draws the feature map, and a per-person Gaussian from the EM/GMM lecture is an exploratory model.
