import json
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import push_video_status as push  # noqa: E402


def send(batch, files, expected, add_to=None, state="sending"):
    row = {"batch": batch, "state": state, "expected": expected, "received": 0,
           "bytes": sum(f["bytes"] for f in files), "done": sum(f["done"] for f in files), "files": files}
    if add_to:
        row["addTo"] = add_to
    return row


class FoldAdded(unittest.TestCase):
    def test_clips_added_to_a_send_show_on_it(self):
        video = send("mx6kdmvx-132084", [{"name": "a.mp4", "bytes": 100, "done": 40, "state": "sending"}], 2)
        added = send("mx6kpgni-u8caos", [{"name": "b.mp4", "bytes": 10, "done": 3, "state": "paused"}], 6,
                     add_to="mx6kdmvx-132084", state="paused")
        rows = push.fold_added([added, video])
        self.assertEqual([row["batch"] for row in rows], ["mx6kdmvx-132084"])
        self.assertEqual([f["name"] for f in rows[0]["files"]], ["a.mp4", "b.mp4"])
        self.assertEqual((rows[0]["expected"], rows[0]["bytes"], rows[0]["done"]), (8, 110, 43))
        self.assertEqual(rows[0]["state"], "sending")

    def test_clips_added_to_an_episode_keep_its_steps(self):
        episode = {"batch": "mx2c2zqq-ef14da", "state": "episode", "stage": "Step 3 of 14"}
        added = send("mx6kpgni-u8caos", [{"name": "b.mp4", "bytes": 10, "done": 3, "state": "sending"}], 1,
                     add_to="mx2c2zqq-ef14da")
        rows = push.fold_added([added, episode])
        self.assertEqual(len(rows), 1)
        self.assertEqual((rows[0]["state"], rows[0]["expected"]), ("episode", 1))
        self.assertEqual(rows[0]["files"][0]["name"], "b.mp4")

    def test_unknown_target_keeps_its_own_row(self):
        added = send("mx6kpgni-u8caos", [], 2, add_to="mx0000aa-000000")
        self.assertEqual(push.fold_added([added]), [added])


    def test_a_sending_video_carries_its_create_time_settings(self):
        import tempfile
        with tempfile.TemporaryDirectory() as inbox:
            os.makedirs(os.path.join(inbox, "mx6kdmvx-132084"))
            with open(os.path.join(inbox, "mx6kdmvx-132084", ".batch.json"), "w") as handle:
                json.dump({"auto": False, "instructions": " Open on the coffee shot ", "phoneBlocked": True,
                           "originalAudio": True}, handle)
            row = push.send_settings({"batch": "mx6kdmvx-132084", "state": "sending"}, inbox)
            self.assertEqual(row["instructions"], "Open on the coffee shot")
            self.assertIs(row["fullAuto"], False)
            self.assertIs(row["phoneBlocked"], True)
            self.assertIs(row["originalAudio"], True)
            episode = push.send_settings({"batch": "mx6kdmvx-132084", "state": "episode"}, inbox)
            self.assertNotIn("instructions", episode)
            missing = push.send_settings({"batch": "mx0000aa-000000", "state": "sending"}, inbox)
            self.assertEqual(missing, {"batch": "mx0000aa-000000", "state": "sending"})

if __name__ == "__main__":
    unittest.main()
